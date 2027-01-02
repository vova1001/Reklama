package sentry

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

const (
	testDSN = "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa@o1.ingest.us.sentry.io/123"
	testID  = "123456789abc4def8abcdef123456789"
	dev     = "https://dev.dealdo.site"
)

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func TestOptIn(t *testing.T) {
	for _, dsn := range []string{"", "http" + testDSN[5:], testDSN + "?x=y", testDSN + "/",
		strings.ReplaceAll(testDSN, "sentry.io", "sentry.io.evil.invalid"),
		strings.ReplaceAll(testDSN, "o1.ingest.us.sentry.io", "127.0.0.1"),
		strings.ReplaceAll(testDSN, "@", ":secret@")} {
		if newClient(dsn, dev) != nil {
			t.Error("accepted invalid DSN")
		}
	}
	if newClient(testDSN, "http://localhost:8000") != nil {
		t.Error("local development must be disabled")
	}
	c := newClient(strings.ReplaceAll(testDSN, ".us.", "."), "https://dealdo.site")
	if c == nil || c.env != "prod" {
		t.Fatal("unrecognized production environment")
	}
}

func TestDelivery(t *testing.T) {
	c := newClient(testDSN, dev)
	if c == nil {
		t.Fatal("disabled")
	}
	c.Backend(testID, "GET", "/api/tasks/{id}", 500, true)
	c.Backend(testID, "GET", "/api/tasks/{id}", 500, true)
	c.Browser(testID, "TypeError", 8, 24)
	if len(c.queue) != 2 {
		t.Fatal("expected independent quotas")
	}
	c.http.Transport = roundTrip(func(req *http.Request) (*http.Response, error) {
		if req.URL.String() != "https://o1.ingest.us.sentry.io/api/123/envelope/" ||
			req.Method != http.MethodPost || req.Header.Get("Content-Type") != "application/x-sentry-envelope" ||
			!strings.Contains(req.Header.Get("X-Sentry-Auth"), "sentry_key=aaa") {
			t.Fatal("incorrect envelope endpoint or headers")
		}
		body, err := io.ReadAll(req.Body)
		if err != nil {
			t.Fatal(err)
		}
		_ = req.Body.Close()
		lines := strings.Split(strings.TrimSpace(string(body)), "\n")
		if len(lines) != 3 || !json.Valid([]byte(lines[0])) || lines[1] != `{"type":"event"}` ||
			!json.Valid([]byte(lines[2])) || !strings.Contains(lines[2], testID) || !strings.Contains(lines[2], "Recovered panic") ||
			strings.Contains(string(body), "aaaaaaaa") || strings.Contains(string(body), "https://") {
			t.Fatal("invalid or sensitive envelope")
		}
		headers := make(http.Header)
		headers.Set("X-Sentry-Rate-Limits", "120:error:project")
		return &http.Response{StatusCode: 429, Header: headers, Body: http.NoBody}, nil
	})
	code, delay := c.send(t.Context(), <-c.queue)
	if code != 429 || delay != 2*time.Minute {
		t.Fatal("missing quota backoff")
	}
	js := string(envelope(<-c.queue, c.env))
	if !strings.Contains(js, "TypeError") || !strings.Contains(js, `"lineno":8`) || !strings.Contains(js, `"environment":"dev"`) {
		t.Fatal("missing JS event data")
	}
}

func TestNoRedirect(t *testing.T) {
	c := newClient(testDSN, dev)
	calls := 0
	c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		_ = r.Body.Close()
		return &http.Response{StatusCode: 307, Header: http.Header{"Location": []string{"https://example.invalid/"}}, Body: http.NoBody}, nil
	})
	c.Backend(testID, "GET", "/api/home", 503, false)
	if code, _ := c.send(t.Context(), <-c.queue); code != 307 || calls != 1 {
		t.Fatal("followed redirect")
	}
}
