// Package sentry sends a bounded, privacy-filtered subset of incidents to Sentry SaaS.
package sentry

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

const dsnFile = "/run/secrets/dealdo-sentry-dsn"

var (
	dsnPattern = regexp.MustCompile(`^https://([a-f0-9]{32})@(o[0-9]{1,24}\.ingest(\.[a-z]{2})?\.sentry\.io)/([0-9]{1,24})$`)
	supportID  = regexp.MustCompile("^[0-9a-f]{32}$")
)

type incident struct {
	id, title, source, kind, route, method string
	status, line, column                   int
	at                                     time.Time
}

// Client is disabled unless an operator explicitly mounts a valid DSN.
type Client struct {
	endpoint, key, env string
	queue              chan incident
	http               *http.Client
	nextAPI, nextJS    atomic.Int64
}

func newClient(dsn, origin string) *Client {
	env := map[string]string{"https://dev.dealdo.site": "dev", "https://dealdo.site": "prod"}[origin]
	m := dsnPattern.FindStringSubmatch(strings.TrimSpace(dsn))
	if m == nil || env == "" {
		return nil
	}
	return &Client{
		endpoint: "https://" + m[2] + "/api/" + m[4] + "/envelope/",
		key:      m[1],
		env:      env,
		queue:    make(chan incident, 8),
		http: &http.Client{
			Timeout:       4 * time.Second,
			Transport:     &http.Transport{DisableKeepAlives: true, MaxResponseHeaderBytes: 16384},
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}
}

// Open starts one asynchronous worker. Absence or misconfiguration never interrupts the API.
func Open(ctx context.Context, origin string, log *slog.Logger) *Client {
	f, err := os.Open(dsnFile)
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			log.Warn("Sentry disabled: cannot read DSN file")
		}
		return nil
	}
	defer func() { _ = f.Close() }()
	data, err := io.ReadAll(io.LimitReader(f, 257))
	client := newClient(string(data), origin)
	if err != nil || len(data) > 256 || client == nil {
		log.Warn("Sentry disabled: invalid DSN or origin")
		return nil
	}
	go client.run(ctx, log)
	log.Info("Sentry enabled", "environment", client.env)
	return client
}

// Backend accepts a router template, never a concrete URL or an error message.
func (c *Client) Backend(id, method, route string, status int, panicCaught bool) {
	kind := "HTTP " + strconv.Itoa(status)
	if panicCaught {
		kind = "Recovered panic"
	}
	c.enqueue(incident{id: id, title: kind + " " + method + " " + route, source: "go",
		kind: kind, method: method, route: route, status: status}, &c.nextAPI)
}

// Browser accepts a fixed error category and coordinates in the application bundle.
func (c *Client) Browser(id, kind string, line, column int) {
	c.enqueue(incident{id: id, title: "Browser " + kind, source: "javascript",
		kind: kind, line: line, column: column}, &c.nextJS)
}

func (c *Client) enqueue(e incident, next *atomic.Int64) {
	// Each source gets its own quota, so browser reports cannot starve the API.
	e.at = time.Now().UTC()
	prev := next.Load()
	if !supportID.MatchString(e.id) || e.at.Unix() < prev || !next.CompareAndSwap(prev, e.at.Unix()+15) {
		return
	}
	select {
	case c.queue <- e:
	default:
	}
}

func envelope(e incident, env string) []byte {
	tags := map[string]string{"component": e.source}
	event := map[string]any{
		"event_id": e.id, "timestamp": e.at, "platform": e.source,
		"environment": env, "level": "error", "message": e.title, "tags": tags,
	}
	if e.source == "go" {
		tags["route"], tags["method"], tags["status"] = e.route, e.method, strconv.Itoa(e.status)
	} else {
		issue := map[string]any{"type": e.kind, "value": e.title}
		if e.line > 0 {
			frame := map[string]any{"filename": "application.js", "lineno": e.line, "colno": e.column, "in_app": true}
			issue["stacktrace"] = map[string]any{"frames": []any{frame}}
		}
		event["exception"] = map[string]any{"values": []any{issue}}
	}
	var out bytes.Buffer
	enc := json.NewEncoder(&out)
	_ = enc.Encode(map[string]string{"event_id": e.id})
	_ = enc.Encode(map[string]string{"type": "event"})
	_ = enc.Encode(event)
	return out.Bytes()
}

func (c *Client) run(ctx context.Context, log *slog.Logger) {
	var resume time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case e := <-c.queue:
			if time.Now().Before(resume) {
				continue
			}
			code, delay := c.send(ctx, e)
			if code < 200 || code >= 300 {
				log.Warn("Sentry delivery failed", "status", code)
			} else {
				log.Info("Sentry accepted", "component", e.source)
			}
			resume = time.Now().Add(delay)
		}
	}
}

func (c *Client) send(ctx context.Context, e incident) (int, time.Duration) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint, bytes.NewReader(envelope(e, c.env)))
	if err != nil {
		return 0, time.Minute
	}
	req.Header.Set("Content-Type", "application/x-sentry-envelope")
	req.Header.Set("X-Sentry-Auth", "Sentry sentry_version=7, sentry_client=dealdo/1, sentry_key="+c.key)
	resp, err := c.http.Do(req)
	if err != nil {
		return 0, time.Minute
	}
	defer func() { _ = resp.Body.Close() }()
	var backoff time.Duration
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		backoff = time.Minute
	}
	for _, limit := range append(resp.Header.Values("X-Sentry-Rate-Limits"), resp.Header.Get("Retry-After")) {
		for _, quota := range strings.Split(limit, ",") {
			seconds, _, _ := strings.Cut(strings.TrimSpace(quota), ":")
			if n, err := strconv.ParseFloat(seconds, 64); err == nil && n > 0 {
				backoff = max(backoff, time.Duration(min(n, 86400)*float64(time.Second)))
			}
		}
	}
	return resp.StatusCode, backoff
}
