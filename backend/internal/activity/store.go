// Package activity хранит ограниченный журнал действий пользователей в PostgreSQL.
package activity

import (
	"context"
	"errors"
	"log/slog"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Event собирает сервер. UserID берётся из сессии, Action и ObjectType — из словаря
// обработчика. Проверка формата здесь дополняет проверку разрешённых имён на входе.
type Event struct {
	UserID     int64
	Source     string
	Action     string
	ObjectType string
	ObjectID   int64 // 0 — идентификатор отсутствует
	Status     int   // 0 — нет HTTP-статуса
	SupportID  string
}

// Recorder записывает одно событие.
type Recorder interface {
	Record(context.Context, Event) error
}

// Store использует пул приложения в текущем окружении.
type Store struct {
	pool *pgxpool.Pool
}

// New создаёт хранилище без запуска фоновых задач.
func New(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

const (
	recordTimeout = 150 * time.Millisecond
	cleanupBatch  = 2000
)

var (
	namePattern    = regexp.MustCompile(`^[0-9]*[a-z][a-z0-9._]*$`)
	supportPattern = regexp.MustCompile(`^[0-9a-f]{32}$`)
)

func (e Event) valid() bool {
	return e.UserID > 0 && (e.Source == "server" || e.Source == "browser") &&
		len(e.Action) <= 80 && namePattern.MatchString(e.Action) &&
		len(e.ObjectType) <= 48 && (e.ObjectType == "" || namePattern.MatchString(e.ObjectType)) &&
		(e.ObjectID == 0 || (e.ObjectID > 0 && e.ObjectType != "")) &&
		(e.Status == 0 || (e.Status >= 100 && e.Status <= 599)) &&
		(e.SupportID == "" || supportPattern.MatchString(e.SupportID))
}

// Record делает одну попытку записи даже при отключении клиента. Лимит времени
// включает ожидание соединения. После тайм-аута результат INSERT может быть неизвестен.
func (s *Store) Record(ctx context.Context, e Event) error {
	if !e.valid() {
		return errors.New("activity: invalid event")
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), recordTimeout)
	defer cancel()
	_, err := s.pool.Exec(ctx, `
		INSERT INTO user_activity (user_id, source, action, object_type, object_id, status, support_id)
		VALUES ($1, $2, $3, $4, NULLIF($5::bigint, 0), $6, $7)`,
		e.UserID, e.Source, e.Action, e.ObjectType, e.ObjectID, e.Status, e.SupportID)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		// В ошибке PostgreSQL могут оказаться значения полей.
		return errors.New("activity: insert failed")
	}
	return nil
}

// cleanup удаляет одну порцию. SKIP LOCKED позволяет нескольким экземплярам
// приложения работать параллельно. 720 часов не зависят от часового пояса БД.
func (s *Store) cleanup(ctx context.Context) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	tag, err := s.pool.Exec(ctx, `
		WITH expired AS (
			SELECT id FROM user_activity
			WHERE occurred_at < now() - interval '720 hours'
			ORDER BY occurred_at, id
			LIMIT $1 FOR UPDATE SKIP LOCKED
		)
		DELETE FROM user_activity a USING expired e WHERE a.id = e.id`, cleanupBatch)
	return tag.RowsAffected(), err
}

// RunCleanup запускается отдельно от запросов. При накопившихся событиях
// обрабатывает не более одной порции в секунду, в остальное время — раз в минуту.
func (s *Store) RunCleanup(ctx context.Context, logger *slog.Logger) {
	if logger == nil {
		logger = slog.Default()
	}
	for ctx.Err() == nil {
		delay := time.Minute
		n, err := s.cleanup(ctx)
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			logger.Warn("журнал действий: ошибка очистки")
		} else if n == cleanupBatch {
			delay = time.Second
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(delay):
		}
	}
}
