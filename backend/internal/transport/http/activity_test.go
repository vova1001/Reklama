package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ohvat/backend/internal/activity"
	"ohvat/backend/internal/domain"
)

type testJournal struct {
	events []activity.Event
	err    error
}

func (j *testJournal) Record(_ context.Context, e activity.Event) error {
	j.events = append(j.events, e)
	return j.err
}

func TestJournalPages(t *testing.T) {
	const endpoint = "/api/me/activity/page"
	const body = `{"page":"app.tasks"}`
	a := &fakeAuth{user: domain.User{ID: 73}}
	j := &testJournal{}
	s := profSrv(a, &fakeProfiles{}, Options{Activity: j})
	off := profSrv(a, &fakeProfiles{}, Options{})
	if rec := serve(off, meReq(http.MethodPost, endpoint, body)); rec.Code != 404 {
		t.Fatalf("disabled: %d", rec.Code)
	}
	for _, srv := range []*Server{s, off} {
		rec := serve(srv, meReq(http.MethodGet, "/api/me", ""))
		if strings.Contains(rec.Body.String(), `"activityEnabled":true`) != (srv == s) {
			t.Fatal("wrong journal flag")
		}
	}
	noSession := httptest.NewRequest(http.MethodPost, endpoint, strings.NewReader(body))
	withCSRF(noSession)
	if rec := serve(s, noSession); rec.Code != 401 {
		t.Fatal(rec.Code)
	}
	noToken := meReq(http.MethodPost, endpoint, body)
	noToken.Header.Del(csrfHeader)
	if rec := serve(s, noToken); rec.Code != 403 {
		t.Fatal(rec.Code)
	}
	for _, invalid := range []string{
		`{"page":"admin.user"}`, `{"page":"app.card","user_id":9}`,
		`{"page":"app.tasks?code=secret"}`, `{"page":"app.tasks","ip":"test"}`,
	} {
		if rec := serve(s, meReq(http.MethodPost, endpoint, invalid)); rec.Code != 400 {
			t.Fatalf("invalid input accepted: %d", rec.Code)
		}
	}
	if len(j.events) != 0 {
		t.Fatal(j.events)
	}
	r := meReq(http.MethodPost, endpoint, body)
	r.Header.Set("X-Request-ID", "untrusted")
	response := serve(s, r)
	if response.Code != 204 || len(j.events) != 1 {
		t.Fatalf("status %d events %v", response.Code, j.events)
	}
	id := response.Header().Get("X-Support-ID")
	want := activity.Event{Source: "browser", UserID: 73, Action: "page.app.tasks", Status: 204, SupportID: id}
	if len(id) != 32 || want != j.events[0] {
		t.Fatalf("expected the session user and server-issued support code: %+v", j.events)
	}
	j.err = errors.New("db private details")
	if rec := serve(s, meReq(http.MethodPost, endpoint, body)); rec.Code != 503 || strings.Contains(rec.Body.String(), "private") {
		t.Fatal("journal error not isolated")
	}
}

func TestJournalOutcomes(t *testing.T) {
	j := &testJournal{}
	s := listSrv(&fakeListings{}, Options{Activity: j})
	for _, tc := range []struct {
		path, body, action string
		id                 int64
		status             int
	}{
		{"/api/me/tasks", `{"title":"private"}`, "task.create", 5, 201},
		{"/api/me/tasks/5/submit?code=private", "", "task.submit", 5, 200},
		{"/api/me/tasks/9/withdraw", "", "task.withdraw", 9, 200},
		{"/api/me/tasks", `{"bad":1}`, "task.create", 0, 400},
	} {
		j.events = nil
		res := serve(s, meReq(http.MethodPost, tc.path, tc.body))
		want := activity.Event{UserID: 3, Source: "server", Action: tc.action, Status: tc.status,
			ObjectType: "task", ObjectID: tc.id, SupportID: res.Header().Get("X-Support-ID")}
		if res.Code != tc.status || len(j.events) != 1 || j.events[0] != want {
			t.Fatalf("%s: status=%d events=%+v", tc.action, res.Code, j.events)
		}
	}
	j.err = errors.New("cannot record")
	if rec := serve(s, meReq(http.MethodDelete, "/api/me/tasks/5", "")); rec.Code != 204 {
		t.Fatal("journal failure hid a completed mutation")
	}
}

func TestJournalAdminDenial(t *testing.T) {
	j := &testJournal{}
	a := newAdminTest(domain.RoleNone, nil)
	a.srv.opt.Activity = j
	for _, action := range []struct{ method, path string }{
		{http.MethodGet, "/api/admin/users/42"},
		{http.MethodPost, "/api/admin/2fa/verify"},
	} {
		j.events = nil
		r := meReq(action.method, action.path, "")
		r.Header.Set("X-User-ID", "42")
		rec := serve(a.srv, r)
		want := activity.Event{Source: "server", UserID: 3, Action: "admin.access_denied",
			Status: http.StatusNotFound, SupportID: rec.Header().Get("X-Support-ID")}
		if rec.Code != 404 || len(j.events) != 1 || j.events[0] != want {
			t.Fatalf("admin denial: %d %+v", rec.Code, j.events)
		}
	}
	j.events = nil
	serve(a.srv, httptest.NewRequest(http.MethodGet, "/api/admin/users", nil))
	serve(a.srv, meReq(http.MethodGet, "/api/missing", ""))
	a.auth.user.StaffRole = domain.RoleAdmin
	serve(a.srv, meReq(http.MethodGet, "/api/admin/me", ""))
	if len(j.events) != 0 {
		t.Fatal("unrelated requests counted as denials")
	}
}

func TestJournalAuth(t *testing.T) {
	j := &testJournal{}
	s := profSrv(&fakeAuth{user: domain.User{ID: 82}}, &fakeProfiles{}, Options{Activity: j})
	rec := serve(s, meReq(http.MethodPost, "/api/auth/email/verify", `{"email":"tester@example.com","code":"123456"}`))
	if rec.Code != 200 || len(j.events) != 1 || j.events[0].UserID != 82 || j.events[0].Action != "login.email" {
		t.Fatalf("login: %d %+v", rec.Code, j.events)
	}
	rec = serve(s, meReq(http.MethodPost, "/api/auth/logout", ""))
	if rec.Code != 204 || len(j.events) != 2 || j.events[1].UserID != 82 || j.events[1].Action != "logout" {
		t.Fatalf("logout: %d %+v", rec.Code, j.events)
	}
}
