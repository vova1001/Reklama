// Package httpapi — транспорт: маршруты, обработчики по api/openapi.yaml, middleware.
// Обработчик только разбирает запрос, зовёт сервис через интерфейс и пишет ответ; логики и SQL здесь нет.
package httpapi

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"ohvat/backend/internal/activity"
	"ohvat/backend/internal/domain"
	"ohvat/backend/internal/service"
)

// HomeService — что транспорту нужно от сервиса главной.
type HomeService interface {
	Get(ctx context.Context) (service.HomeView, error)
}

// HealthService — проверка живости.
type HealthService interface {
	Check(ctx context.Context) error
}

// AuthService — что транспорту нужно от сервиса входа.
type AuthService interface {
	Methods() service.Methods
	StartEmail(ctx context.Context, email string, consent bool, ip string) (service.CodeSent, error)
	VerifyEmail(ctx context.Context, email, code string) (service.LoginResult, error)
	LoginTelegram(ctx context.Context, data map[string]string, consent bool) (service.LoginResult, error)
	StartGoogle(consent bool) (service.GoogleStart, error)
	LoginGoogle(ctx context.Context, code, verifier string) (service.LoginResult, error)
	Session(ctx context.Context, token string) (domain.User, error)
	Logout(ctx context.Context, token string) error
	LogoutEverywhere(ctx context.Context, userID int64) (int64, error)
	StartTelegramBot(ctx context.Context, consent bool, ip string) (service.TelegramBotStart, error)
	WaitTelegramBot(ctx context.Context, browserSecret string, wait time.Duration) (service.BotLoginStatus, service.LoginResult, error)
}

// ProfileService — режим аккаунта и профили режимов.
type ProfileService interface {
	Overview(ctx context.Context, u domain.User) (service.Overview, error)
	SwitchMode(ctx context.Context, u domain.User, mode string) (service.Overview, error)
	SaveBasics(ctx context.Context, u domain.User, b domain.Basics) (domain.User, error)
	Business(ctx context.Context, u domain.User) (*domain.BusinessProfile, error)
	SaveBusiness(ctx context.Context, u domain.User, p domain.BusinessProfile) (domain.BusinessProfile, error)
	Creator(ctx context.Context, u domain.User) (*domain.CreatorProfile, error)
	SaveCreator(ctx context.Context, u domain.User, p domain.CreatorProfile) (domain.CreatorProfile, error)
}

// TaskService — задания бизнеса и лента.
type TaskService interface {
	List(ctx context.Context, u domain.User) ([]domain.Task, error)
	Get(ctx context.Context, u domain.User, id int64) (domain.Task, error)
	Create(ctx context.Context, u domain.User, in service.TaskInput) (domain.Task, error)
	Update(ctx context.Context, u domain.User, id int64, in service.TaskInput) (domain.Task, error)
	Delete(ctx context.Context, u domain.User, id int64) error
	Submit(ctx context.Context, u domain.User, id int64) (domain.Task, error)
	Withdraw(ctx context.Context, u domain.User, id int64) (domain.Task, error)
	Archive(ctx context.Context, u domain.User, id int64) (domain.Task, error)
	Unarchive(ctx context.Context, u domain.User, id int64) (domain.Task, error)
	DiscardRevision(ctx context.Context, u domain.User, id int64) (domain.Task, error)
	Feed(ctx context.Context, q service.FeedQuery) (service.FeedPage, error)
	Public(ctx context.Context, id int64) (domain.Task, error)
}

// CardService — анкета автора.
type CardService interface {
	Get(ctx context.Context, u domain.User) (*domain.CreatorCard, error)
	Save(ctx context.Context, u domain.User, in service.CardInput) (domain.CreatorCard, error)
	Submit(ctx context.Context, u domain.User) (domain.CreatorCard, error)
	Withdraw(ctx context.Context, u domain.User) (domain.CreatorCard, error)
	DiscardRevision(ctx context.Context, u domain.User) (domain.CreatorCard, error)
	Feed(ctx context.Context, q service.FeedQuery) (service.CardPage, error)
	Public(ctx context.Context, userID int64) (domain.CreatorCard, error)
}

// DraftService — черновики форм редактора (состояние формы как есть).
type DraftService interface {
	Get(ctx context.Context, u domain.User, form string) (*domain.FormDraft, error)
	Save(ctx context.Context, u domain.User, form string, data []byte) (time.Time, error)
	Delete(ctx context.Context, u domain.User, form string) error
	MaxBytes() int
}

// CategoryService — справочник и свои категории.
type CategoryService interface {
	List(ctx context.Context, u domain.User) (service.CategoryList, error)
	Similar(ctx context.Context, u domain.User, q string) ([]domain.CategoryInfo, error)
	Create(ctx context.Context, u domain.User, title string) (domain.CategoryInfo, bool, error)
}

// FormatService — подсказки при вводе своего формата.
type FormatService interface {
	Similar(ctx context.Context, u domain.User, q string) ([]domain.Format, error)
}

// MediaService — фото: загрузка, удаление, аватар, просмотр с правами.
type MediaService interface {
	MaxBytes() int64
	Upload(ctx context.Context, u domain.User, in service.UploadInput) (domain.Media, error)
	Delete(ctx context.Context, u domain.User, id string) error
	SetAvatar(ctx context.Context, u domain.User, id string) (string, error)
	Open(ctx context.Context, viewerID int64, id string, size int) (service.Blob, bool, error)
	// OpenForReview — фото на проверке для сотрудника (право media.private).
	OpenForReview(ctx context.Context, viewer domain.User, id string, size int) (service.Blob, error)
}

// Services — сервисы, которые обслуживает транспорт.
type Services struct {
	Home       HomeService
	Health     HealthService
	Auth       AuthService
	Profiles   ProfileService
	Tasks      TaskService
	Cards      CardService
	Categories CategoryService
	Formats    FormatService
	Media      MediaService
	Drafts     DraftService
	Social     SocialService // nil — подтверждение соцсетей выключено
	Pages      PageService   // nil — страниц бизнеса и авторов нет
	Videos     VideoService  // nil — загрузка видео выключена
	Notices    NoticesService
	// Админка (nil TwoFactor — админка выключена).
	TwoFactor  TwoFactorService
	Review     ReviewService
	Complaints ComplaintService
	StaffUsers StaffUserService
	Audit      AuditService
	Settings   SettingsService
	Dashboard  DashboardService
}

// Reporter receives only fixed categories, router templates and server-created references.
type Reporter interface {
	Backend(id, method, route string, status int, panicCaught bool)
	Browser(id, kind string, line, column int)
}

// Options — настройки транспорта (из config).
type Options struct {
	Reporter      Reporter
	Activity      activity.Recorder
	Origin        string // схема+хост сайта из PUBLIC_URL — для проверки Origin
	SecureCookies bool   // PUBLIC_URL на https
	// Лимиты (токен-бакеты); nil — без лимита. APILimiter — весь /api по адресу; AuthLimiter — вход по адресу
	// (строже); UserLimiter — /api/me* по пользователю.
	APILimiter  Limiter
	AuthLimiter Limiter
	UserLimiter Limiter
	// UploadLimiter — загрузки фото по пользователю.
	UploadLimiter Limiter
	// DraftLimiter — сохранения черновиков форм по пользователю.
	DraftLimiter Limiter
	// AdminLimiter — запросы к админке по пользователю; MFALimiter — попытки 2FA (строже); ComplaintLimiter —
	// жалобы по пользователю.
	AdminLimiter     Limiter
	MFALimiter       Limiter
	ComplaintLimiter Limiter
	BotWait          time.Duration // сколько ждать подтверждения в боте в одном запросе (long-poll), 25 с
	// TelegramWebhook — приём обновлений бота (transport/telegram); nil — бот выключен.
	// Свой секрет вместо CSRF и свой лимит, поэтому вне группы /api.
	TelegramWebhook http.Handler
}

// Server — HTTP API.
type Server struct {
	home       HomeService
	health     HealthService
	auth       AuthService
	profiles   ProfileService
	tasks      TaskService
	cards      CardService
	categories CategoryService
	formats    FormatService
	media      MediaService
	drafts     DraftService
	social     SocialService
	pages      PageService
	videos     VideoService
	notices    NoticesService
	twoFactor  TwoFactorService
	review     ReviewService
	complaints ComplaintService
	staffUsers StaffUserService
	audit      AuditService
	settings   SettingsService
	dashboard  DashboardService
	opt        Options
	metrics    requestMetrics
}

// New создаёт API.
func New(svc Services, opt Options) *Server {
	if opt.BotWait <= 0 {
		opt.BotWait = 25 * time.Second
	}
	return &Server{
		home: svc.Home, health: svc.Health, auth: svc.Auth, profiles: svc.Profiles, tasks: svc.Tasks, cards: svc.Cards,
		categories: svc.Categories, formats: svc.Formats, media: svc.Media, drafts: svc.Drafts, social: svc.Social,
		pages: svc.Pages, videos: svc.Videos, notices: svc.Notices,
		twoFactor: svc.TwoFactor, review: svc.Review, complaints: svc.Complaints, staffUsers: svc.StaffUsers, audit: svc.Audit,
		settings: svc.Settings, dashboard: svc.Dashboard, opt: opt,
	}
}

// Routes — все маршруты API.
func (s *Server) Routes() http.Handler {
	r := chi.NewRouter()
	r.Use(requestID, s.logRequests(r, s.opt.Reporter))
	r.Get("/healthz", s.getHealth)
	r.With(limit(s.opt.APILimiter, byIP("browser-error:"))).Post("/api/telemetry/js-error", s.browserError)
	r.With(limit(s.opt.APILimiter, byIP("media:"))).Get("/media/{id}/{file}", s.getMedia)
	if s.opt.TelegramWebhook != nil {
		r.Post("/api/telegram/webhook", s.opt.TelegramWebhook.ServeHTTP)
	}
	r.Route("/api", func(r chi.Router) {
		r.Use(limit(s.opt.APILimiter, byIP("ip:")), s.client, s.csrf)
		r.Get("/home", s.getHome)
		r.Get("/tasks", s.getFeed)
		r.Get("/tasks/{id}", s.getPublicTask)
		if s.pages != nil {
			r.Get("/pages/{kind}/{slug}", s.getPublicPage)
		}
		r.Group(func(r chi.Router) {
			r.Use(noStore, s.requireUser, limit(s.opt.UserLimiter, byUser("user:")))
			r.Get("/cards", s.getCardFeed)
			r.Get("/cards/{id}", s.getPublicCard)
		})
		r.Route("/auth", func(r chi.Router) {
			r.Use(noStore)
			r.Get("/config", s.getAuthConfig)
			r.Post("/logout", s.postLogout)
			r.Group(func(r chi.Router) {
				r.Use(limit(s.opt.AuthLimiter, byIP("auth:")))
				r.Post("/email/start", s.postEmailStart)
				r.Post("/email/verify", s.postEmailVerify)
				r.Post("/telegram", s.postTelegram)
				r.Post("/telegram/bot/start", s.postBotStart)
				r.Post("/telegram/bot/status", s.postBotStatus)
				r.Get("/google/start", s.getGoogleStart)
				r.Get("/google/callback", s.getGoogleCallback)
			})
		})
		if s.social != nil {
			r.With(noStore).Get("/social/{platform}/callback", s.getSocialCallback)
		}
		if s.complaints != nil {
			r.With(noStore, s.requireUser, limit(s.opt.ComplaintLimiter, byUser("complaint:"))).Post("/complaints", s.postComplaint)
		}
		if s.twoFactor != nil {
			r.Route("/admin", s.adminRoutes)
		}
		r.Route("/me", func(r chi.Router) {
			r.Use(noStore, s.requireUser, limit(s.opt.UserLimiter, byUser("user:")))
			r.Get("/", s.getMe)
			if s.opt.Activity != nil {
				r.Post("/activity/page", s.pageView)
			}
			r.Patch("/mode", s.patchMode)
			r.Put("/profile", s.putBasics)
			r.Get("/profile/business", s.getBusiness)
			r.Put("/profile/business", s.putBusiness)
			r.Get("/profile/creator", s.getCreator)
			r.Put("/profile/creator", s.putCreator)
			r.Post("/logout-all", s.postLogoutAll)
			r.Put("/avatar", s.putAvatar)

			r.Get("/tasks", s.listMyTasks)
			r.Post("/tasks", s.createTask)
			r.Get("/tasks/{id}", s.getMyTask)
			r.Put("/tasks/{id}", s.updateTask)
			r.Delete("/tasks/{id}", s.deleteTask)
			r.Post("/tasks/{id}/submit", s.submitTask)
			r.Post("/tasks/{id}/withdraw", s.withdrawTask)
			r.Post("/tasks/{id}/archive", s.archiveTask)
			r.Post("/tasks/{id}/unarchive", s.unarchiveTask)
			r.Delete("/tasks/{id}/revision", s.discardTaskRevision)

			r.Get("/card", s.getCard)
			r.Put("/card", s.putCard)
			r.Post("/card/submit", s.submitCard)
			r.Post("/card/withdraw", s.withdrawCard)
			r.Delete("/card/revision", s.discardCardRevision)

			r.Get("/categories", s.getCategories)
			r.Get("/categories/similar", s.getSimilarCategories)
			r.Post("/categories", s.createCategory)
			r.Get("/formats/similar", s.getSimilarFormats)

			r.With(limit(s.opt.UploadLimiter, byUser("upload:"))).Post("/media", s.uploadMedia)
			if s.videos != nil {
				r.With(limit(s.opt.UploadLimiter, byUser("upload:"))).Post("/media/video", s.uploadVideo)
			}
			if s.pages != nil {
				r.Get("/pages/{kind}", s.getMyPage)
				r.Put("/pages/{kind}", s.putMyPage)
				r.Put("/pages/{kind}/slug", s.putPageSlug)
				r.Post("/pages/{kind}/submit", s.submitPage)
				r.Post("/pages/{kind}/withdraw", s.withdrawPage)
				r.Delete("/pages/{kind}/revision", s.discardPageRevision)
			}
			r.Delete("/media/{id}", s.deleteMedia)

			r.Get("/notifications", s.getNotifications)
			r.Post("/notifications/read", s.postNotificationsRead)

			r.Get("/drafts/{form}", s.getDraft)
			r.With(limit(s.opt.DraftLimiter, byUser("draft:"))).Put("/drafts/{form}", s.putDraft)
			r.Delete("/drafts/{form}", s.deleteDraft)

			if s.social != nil {
				r.Get("/social", s.getSocial)
				r.Post("/social/{platform}/start", s.postSocialStart)
				r.Post("/social/accounts/{id}/refresh", s.postSocialRefresh)
				r.Delete("/social/accounts/{id}", s.deleteSocialAccount)
			}
		})
		r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
			writeError(w, http.StatusNotFound, "not_found", "Такого адреса нет.")
		})
		r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
			writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Этот метод не поддерживается.")
		})
	})
	return r
}

func (s *Server) getHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := s.health.Check(ctx); err != nil {
		slog.ErrorContext(r.Context(), "healthz: база недоступна", "err", err)
		writeError(w, http.StatusServiceUnavailable, "db_unavailable", "База данных недоступна.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) getHome(w http.ResponseWriter, r *http.Request) {
	v, err := s.home.Get(r.Context())
	if err != nil {
		slog.ErrorContext(r.Context(), "главная: данные", "err", err)
		writeError(w, http.StatusInternalServerError, "internal", "Что-то пошло не так. Попробуйте позже.")
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	writeJSON(w, http.StatusOK, toHomeDTO(v))
}

// writeJSON отправляет ответ JSON.
func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Error("ответ JSON", "err", err)
	}
}

// writeError — единый формат ошибки (components/schemas/Error).
func writeError(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, errorDTO{Error: errorBody{Code: code, Message: msg}})
}
