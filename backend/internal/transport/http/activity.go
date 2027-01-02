package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"ohvat/backend/internal/activity"
	"ohvat/backend/internal/logx"
)

// activityRef lives only for this request. A downstream handler can attribute
// the response to a verified session or login without trusting client headers.
type activityKey struct{}
type activityRef struct {
	userID, objectID int64
	adminDenied      bool
}

func markActor(r *http.Request, userID int64) {
	if ref, ok := r.Context().Value(activityKey{}).(*activityRef); ok {
		ref.userID = userID
	}
}

func markObject(r *http.Request, id int64) {
	if ref, ok := r.Context().Value(activityKey{}).(*activityRef); ok {
		ref.objectID = id
	}
}

// An HTTP outcome, not a transaction log. No paths, parameters or request bodies
// are written to PostgreSQL. Rejected operations keep their actual status.
var activities = map[string]struct{ action, object string }{
	"POST /api/auth/email/verify":                       {"login.email", ""},
	"POST /api/auth/telegram":                           {"login.telegram", ""},
	"POST /api/auth/telegram/bot/status":                {"login.telegram_bot", ""},
	"GET /api/auth/google/callback":                     {"login.google", ""},
	"POST /api/auth/logout":                             {"logout", ""},
	"POST /api/complaints":                              {"complaint.create", ""},
	"PATCH /api/me/mode":                                {"account.mode", ""},
	"PUT /api/me/profile":                               {"profile.update", ""},
	"PUT /api/me/profile/business":                      {"profile.business", ""},
	"PUT /api/me/profile/creator":                       {"profile.creator", ""},
	"POST /api/me/logout-all":                           {"logout.all", ""},
	"PUT /api/me/avatar":                                {"profile.avatar", ""},
	"POST /api/me/tasks":                                {"task.create", "task"},
	"GET /api/me/tasks/{id}":                            {"task.read_denied", "task"},
	"PUT /api/me/tasks/{id}":                            {"task.update", "task"},
	"DELETE /api/me/tasks/{id}":                         {"task.delete", "task"},
	"POST /api/me/tasks/{id}/submit":                    {"task.submit", "task"},
	"POST /api/me/tasks/{id}/withdraw":                  {"task.withdraw", "task"},
	"POST /api/me/tasks/{id}/archive":                   {"task.archive", "task"},
	"POST /api/me/tasks/{id}/unarchive":                 {"task.unarchive", "task"},
	"DELETE /api/me/tasks/{id}/revision":                {"task.discard_revision", "task"},
	"PUT /api/me/card":                                  {"card.update", ""},
	"POST /api/me/card/submit":                          {"card.submit", ""},
	"POST /api/me/card/withdraw":                        {"card.withdraw", ""},
	"DELETE /api/me/card/revision":                      {"card.discard_revision", ""},
	"POST /api/me/categories":                           {"category.create", ""},
	"POST /api/me/media":                                {"media.upload", ""},
	"POST /api/me/media/video":                          {"media.upload_video", ""},
	"DELETE /api/me/media/{id}":                         {"media.delete", ""},
	"PUT /api/me/pages/{kind}":                          {"public_page.update", ""},
	"PUT /api/me/pages/{kind}/slug":                     {"public_page.rename", ""},
	"POST /api/me/pages/{kind}/submit":                  {"public_page.submit", ""},
	"POST /api/me/pages/{kind}/withdraw":                {"public_page.withdraw", ""},
	"DELETE /api/me/pages/{kind}/revision":              {"public_page.discard_revision", ""},
	"POST /api/me/notifications/read":                   {"notifications.read", ""},
	"PUT /api/me/drafts/{form}":                         {"draft.save", ""},
	"DELETE /api/me/drafts/{form}":                      {"draft.delete", ""},
	"POST /api/me/social/{platform}/start":              {"social.start", ""},
	"POST /api/me/social/accounts/{id}/refresh":         {"social.refresh", "social_account"},
	"DELETE /api/me/social/accounts/{id}":               {"social.disconnect", "social_account"},
	"POST /api/admin/2fa/setup":                         {"admin.mfa.setup", ""},
	"POST /api/admin/2fa/confirm":                       {"admin.mfa.confirm", ""},
	"POST /api/admin/2fa/verify":                        {"admin.mfa.verify", ""},
	"POST /api/admin/2fa/backup-codes":                  {"admin.mfa.codes", ""},
	"POST /api/admin/queue/next":                        {"admin.queue.next", ""},
	"POST /api/admin/review/{kind}/{id}/claim":          {"admin.review.claim", "review"},
	"POST /api/admin/review/{kind}/{id}/release":        {"admin.review.release", "review"},
	"POST /api/admin/review/{kind}/{id}/decision":       {"admin.review.decision", "review"},
	"POST /api/admin/decisions/{id}/undo":               {"admin.decision.undo", "decision"},
	"POST /api/admin/categories/{id}/decision":          {"admin.category.decision", "category"},
	"POST /api/admin/formats/decision":                  {"admin.format.decision", ""},
	"POST /api/admin/complaints/{subject}/{id}/resolve": {"admin.complaints.resolve", "subject"},
	"POST /api/admin/users/{id}/block":                  {"admin.user.block", "user"},
	"POST /api/admin/users/{id}/unblock":                {"admin.user.unblock", "user"},
	"PUT /api/admin/users/{id}/role":                    {"admin.user.role", "user"},
	"POST /api/admin/users/{id}/reset-2fa":              {"admin.user.reset_mfa", "user"},
	"PUT /api/admin/settings":                           {"admin.settings.update", ""},
}

func (s *Server) observeOutcome(r *http.Request, ref *activityRef, key routeKey, status int) {
	if ref == nil || ref.userID <= 0 {
		return
	}
	// Only a denial from requireStaff counts. A missing resource, a browser
	// event or a guessed URL cannot create a second event for the same request.
	if ref.adminDenied && status == http.StatusNotFound {
		s.saveActivity(r.Context(), activity.Event{
			UserID: ref.userID, Source: "server", Action: "admin.access_denied", Status: status,
		})
		return
	}
	label, ok := activities[key.method+" "+key.route]
	if !ok || (label.action == "task.read_denied" && status != http.StatusForbidden && status != http.StatusNotFound) {
		return
	}
	id := ref.objectID
	if id == 0 && label.object != "" {
		if parsed, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64); err == nil && parsed > 0 {
			id = parsed
		}
	}
	s.saveActivity(r.Context(), activity.Event{
		UserID: ref.userID, Source: "server", Action: label.action,
		ObjectType: label.object, ObjectID: id, Status: status,
	})
}

func (s *Server) saveActivity(ctx context.Context, e activity.Event) bool {
	e.SupportID = logx.SupportID(ctx)
	if err := s.opt.Activity.Record(ctx, e); err != nil {
		slog.WarnContext(ctx, "Activity record failed")
		return false
	}
	return true
}

func knownPage(page string) bool {
	switch page {
	case "app.feed", "app.card", "app.creator", "app.notifications", "app.page", "app.profile",
		"app.settings", "app.task", "app.tasks", "app.task_edit", "app.task_new",
		"admin.dashboard", "admin.2fa", "admin.audit", "admin.complaints", "admin.complaint",
		"admin.queue", "admin.review", "admin.settings", "admin.users", "admin.user":
		return true
	}
	return false
}

// A browser signal is kept separate from server-observed operations.
func (s *Server) pageView(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Page string `json:"page"`
	}
	if !decodeN(w, r, &in, 256) {
		return
	}
	u := currentUser(r)
	if !knownPage(in.Page) || (strings.HasPrefix(in.Page, "admin.") && !u.Staff()) {
		writeError(w, http.StatusBadRequest, "invalid_page", "Неизвестный раздел.")
		return
	}
	if !s.saveActivity(r.Context(), activity.Event{
		UserID: u.ID, Source: "browser", Action: "page." + in.Page, Status: http.StatusNoContent,
	}) {
		writeError(w, http.StatusServiceUnavailable, "activity_unavailable", "Журнал временно недоступен.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
