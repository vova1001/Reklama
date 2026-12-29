package httpapi

import (
	"context"
	"encoding/json"
	"log/slog"
	"maps"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"ohvat/backend/internal/logx"
)

// Границы в секундах. Счётчики накопительные за время работы процесса.
var durationBounds = [...]float64{0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60}

type routeKey struct {
	method string
	route  string
}

type routeStats struct {
	counts map[int]uint64
	bins   [len(durationBounds) + 1]uint64
	sum    float64
}

type requestMetrics struct {
	mu   sync.Mutex
	rows map[routeKey]*routeStats
}

func (m *requestMetrics) record(key routeKey, status int, seconds float64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.rows == nil {
		m.rows = make(map[routeKey]*routeStats)
	}
	row := m.rows[key]
	if row == nil {
		row = &routeStats{counts: make(map[int]uint64)}
		m.rows[key] = row
	}
	row.counts[status]++
	row.sum += seconds
	i := 0
	for i < len(durationBounds) && seconds > durationBounds[i] {
		i++
	}
	row.bins[i]++
}

// Повторный поиск нужен, если лимитер или проверка доступа прервали обработку
// до конечного маршрута. В метрики и журнал попадает только шаблон chi.
func requestRoute(mux *chi.Mux, r *http.Request, status int) routeKey {
	method := r.Method
	switch method {
	case "GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS":
	default:
		method = "OTHER"
	}
	route := chi.RouteContext(r.Context()).RoutePattern()
	if status >= 400 || route == "" {
		path := r.URL.RawPath
		if path == "" {
			path = r.URL.Path
		}
		route = mux.Find(chi.NewRouteContext(), method, path)
	}
	if route == "" || strings.Contains(route, "*") {
		route = "unmatched"
	}
	return routeKey{method, strings.TrimSuffix(route, "/")}
}

func (s *Server) logRequests(mux *chi.Mux, reporter Reporter) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			var ref *activityRef
			if s.opt.Activity != nil {
				ref = &activityRef{}
				r = r.WithContext(context.WithValue(r.Context(), activityKey{}, ref))
			}
			ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			panicCaught := serveSafely(ww, r, next)
			if r.URL.Path == "/healthz" {
				return
			}
			status := ww.Status()
			if status == 0 {
				status = http.StatusOK
			}
			key := requestRoute(mux, r, status)
			s.observeOutcome(r, ref, key, status)
			elapsed := time.Since(start)
			s.metrics.record(key, status, elapsed.Seconds())
			if reporter != nil && (status >= 500 || panicCaught) {
				reporter.Backend(logx.SupportID(r.Context()), key.method, key.route, status, panicCaught)
			}
			slog.InfoContext(r.Context(), "http", "method", key.method, "route", key.route, "status", status, "ms", elapsed.Milliseconds())
		})
	}
}

type routeSnapshot struct {
	Method  string            `json:"method"`
	Route   string            `json:"route"`
	Counts  map[int]uint64    `json:"counts"`
	Buckets map[string]uint64 `json:"buckets"`
	Sum     float64           `json:"sum"`
}

func (m *requestMetrics) snapshot() []routeSnapshot {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]routeSnapshot, 0, len(m.rows))
	for key, row := range m.rows {
		buckets := make(map[string]uint64, len(row.bins))
		var count uint64
		for i, bound := range durationBounds {
			count += row.bins[i]
			buckets[strconv.FormatFloat(bound, 'f', -1, 64)] = count
		}
		buckets["+Inf"] = count + row.bins[len(durationBounds)]
		out = append(out, routeSnapshot{key.method, key.route, maps.Clone(row.counts), buckets, row.sum})
	}
	return out
}

// MetricsHandler подключается к отдельному локальному серверу, вне Routes.
func (s *Server) MetricsHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /metrics", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(s.metrics.snapshot())
	})
	return mux
}

// No request body or free text. Empty headers support earlier clients.
var browserReport = regexp.MustCompile("^(Error|TypeError|RangeError|SyntaxError|ReferenceError|URIError|UnhandledRejection):([0-9]{1,6}):([0-9]{1,8})$")

func (s *Server) browserError(w http.ResponseWriter, r *http.Request) {
	if s.opt.Origin == "" || r.Header.Get("Origin") != s.opt.Origin || r.ContentLength != 0 {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if values := r.Header.Values("X-DealDo-Error"); len(values) > 0 {
		if len(values) != 1 || len(values[0]) > 40 {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		parts := browserReport.FindStringSubmatch(values[0])
		if parts == nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if s.opt.Reporter != nil {
			line, _ := strconv.Atoi(parts[2])
			column, _ := strconv.Atoi(parts[3])
			s.opt.Reporter.Browser(logx.SupportID(r.Context()), parts[1], line, column)
		}
	}
	w.WriteHeader(http.StatusNoContent)
}
