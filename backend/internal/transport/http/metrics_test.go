package httpapi

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"ohvat/backend/internal/logx"
)

func TestPrivateRouteMetrics(t *testing.T) {
	s := newSrv(panicHome{}, fakeDB{})
	metrics := s.MetricsHandler()
	scrape := func() string {
		rec := httptest.NewRecorder()
		metrics.ServeHTTP(rec, httptest.NewRequest("GET", "/metrics", nil))
		if rec.Code != 200 {
			t.Fatalf("scrape status %d", rec.Code)
		}
		return strings.TrimSpace(rec.Body.String())
	}
	if got := scrape(); got != "[]" {
		t.Fatalf("empty snapshot: %s", got)
	}
	for _, path := range []string{"/api/me/tasks/private-id?key=secret", "/api/me/tasks/another-id"} {
		if rec := do(t, s, "GET", path); rec.Code != 401 {
			t.Fatalf("expected early authentication failure, got %d", rec.Code)
		}
	}
	do(t, s, "GET", "/healthz")
	do(t, s, "GET", "/api/home")
	do(t, s, "SECRET", "/api/no-such-route")
	if rec := do(t, s, "GET", "/metrics"); rec.Code != 404 {
		t.Fatalf("public metrics endpoint returned %d", rec.Code)
	}
	body := scrape()
	for _, forbidden := range []string{"private-id", "another-id", "secret", "SECRET", "/healthz", "support_id", "/metrics", "no-such-route"} {
		if strings.Contains(body, forbidden) {
			t.Fatalf("forbidden label %q in %s", forbidden, body)
		}
	}
	var rows []routeSnapshot
	if err := json.Unmarshal([]byte(body), &rows); err != nil {
		t.Fatal(err)
	}
	if len(rows) != 4 {
		t.Fatalf("want 4 aggregate rows, got %s", body)
	}
	seen := make(map[routeKey]routeSnapshot)
	for _, row := range rows {
		seen[routeKey{row.Method, row.Route}] = row
	}
	tasks := seen[routeKey{"GET", "/api/me/tasks/{id}"}]
	if tasks.Counts[401] != 2 || tasks.Buckets["+Inf"] != 2 || seen[routeKey{"GET", "/api/home"}].Counts[500] != 1 ||
		seen[routeKey{"OTHER", "unmatched"}].Buckets["+Inf"] != 1 || seen[routeKey{"GET", "unmatched"}].Counts[404] != 1 {
		t.Fatalf("bad aggregation: %s", body)
	}
}

func TestSupportID(t *testing.T) {
	var logs bytes.Buffer
	old := slog.Default()
	slog.SetDefault(slog.New(logx.NewHandler(slog.NewJSONHandler(&logs, nil))))
	defer slog.SetDefault(old)
	s := newSrv(fakeHome{}, fakeDB{})
	spoof := strings.Repeat("a", 32)
	var previous string
	for range 2 {
		logs.Reset()
		req := httptest.NewRequest(http.MethodGet, "/api/me/tasks/private-id?token=secret", nil)
		req.Header.Set("X-Support-ID", spoof)
		req.Header.Set("X-Request-ID", "external-id")
		rec := serve(s, req)
		id := rec.Header().Get("X-Support-ID")
		if _, err := hex.DecodeString(id); err != nil || len(id) != 32 || id == previous || id == spoof {
			t.Fatalf("invalid server ID %q", id)
		}
		previous = id
		if rec.Header().Get("X-Request-ID") != "external-id" {
			t.Fatal("request ID compatibility lost")
		}
		var entry map[string]any
		if err := json.Unmarshal(logs.Bytes(), &entry); err != nil {
			t.Fatal(err)
		}
		if entry["support_id"] != id || entry["route"] != "/api/me/tasks/{id}" || strings.Contains(logs.String(), "private-id") || strings.Contains(logs.String(), "secret") {
			t.Fatalf("unexpected request log %s", logs.String())
		}
	}
}

func TestConcurrentRouteHistogram(t *testing.T) {
	var m requestMetrics
	key := routeKey{"GET", "/api/tasks/{id}"}
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() {
			m.record(key, 200, 0.1)
			m.record(key, 500, 61)
			_ = m.snapshot()
		})
	}
	wg.Wait()
	row := m.snapshot()[0]
	if row.Buckets["0.05"] != 0 || row.Buckets["0.1"] != 8 || row.Buckets["60"] != 8 || row.Buckets["+Inf"] != 16 ||
		row.Sum < 488.79 || row.Sum > 488.81 || row.Counts[200] != 8 || row.Counts[500] != 8 {
		t.Fatalf("unexpected histogram: %+v", row)
	}
}
