package activity

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"ohvat/backend/migrations"
)

func TestEventValidation(t *testing.T) {
	base := Event{UserID: 8, Source: "server", Action: "task.submit", ObjectType: "task", ObjectID: 9, Status: 201}
	page := Event{UserID: 8, Source: "browser", Action: "page.app.feed"}
	if !base.valid() || !page.valid() {
		t.Fatal("корректное событие отклонено")
	}
	for name, change := range map[string]func(*Event){
		"user":        func(e *Event) { e.UserID = 0 },
		"source":      func(e *Event) { e.Source = "other" },
		"empty":       func(e *Event) { e.Action = "" },
		"long":        func(e *Event) { e.Action = strings.Repeat("x", 81) },
		"ip":          func(e *Event) { e.Action = "192.0.2.1" },
		"url":         func(e *Event) { e.Action = "/tasks/9?code=x" },
		"multiline":   func(e *Event) { e.Action = "task.submit\n" },
		"uppercase":   func(e *Event) { e.Action = "Task.submit" },
		"long object": func(e *Event) { e.ObjectType = strings.Repeat("x", 49) },
		"object":      func(e *Event) { e.ObjectType = "free text" },
		"missing":     func(e *Event) { e.ObjectType = "" },
		"negative":    func(e *Event) { e.ObjectID = -1 },
		"low":         func(e *Event) { e.Status = 99 },
		"high":        func(e *Event) { e.Status = 600 },
		"short":       func(e *Event) { e.SupportID = "abc" },
		"hex":         func(e *Event) { e.SupportID = strings.Repeat("A", 32) },
	} {
		e := base
		change(&e)
		if e.valid() {
			t.Errorf("%s: некорректное событие принято", name)
		}
	}
}

// Отдельная схема с собственными миграциями не затрагивает тесты repository.
func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL не задан")
	}
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	schema := fmt.Sprintf("activity_test_%d", time.Now().UnixNano())
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	cfg.MaxConns = 2
	pool, err := pgxpool.NewWithConfig(t.Context(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(t.Context(), "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if _, err := pool.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	if err := migrations.Up(pool); err != nil {
		t.Fatal(err)
	}
	return pool
}

func TestRecordPostgres(t *testing.T) {
	pool := testPool(t)
	var recorder Recorder = New(pool)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	want := Event{
		UserID: 8, Source: "server", Action: "task.submit", ObjectType: "task",
		ObjectID: 9, Status: 201, SupportID: "0123456789abcdef0123456789abcdef",
	}
	if err := recorder.Record(ctx, want); err != nil {
		t.Fatal(err)
	}
	var got Event
	err := pool.QueryRow(t.Context(), `
		SELECT user_id, source, action, object_type, object_id, status, support_id
		FROM user_activity WHERE occurred_at IS NOT NULL AND id > 0`).Scan(
		&got.UserID, &got.Source, &got.Action, &got.ObjectType, &got.ObjectID, &got.Status, &got.SupportID)
	if err != nil || got != want {
		t.Fatalf("запись после отключения клиента: %+v, %v", got, err)
	}
	page := Event{UserID: 17, Source: "browser", Action: "page.app.feed"}
	if err := recorder.Record(t.Context(), page); err != nil {
		t.Fatal(err)
	}
	var total, pages int
	err = pool.QueryRow(t.Context(), `
		SELECT count(*), count(*) FILTER (WHERE user_id = 17 AND source = 'browser'
			AND action = 'page.app.feed' AND object_id IS NULL AND object_type = ''
			AND status = 0 AND support_id = '')
		FROM user_activity`).Scan(&total, &pages)
	if err != nil || total != 2 || pages != 1 {
		t.Fatalf("записей %d, страниц %d, ошибка %v", total, pages, err)
	}

	// Ограничения действуют и при обходе Record.
	for _, action := range []string{"", "a/b", "192.0.2.1", "текст", strings.Repeat("x", 81)} {
		_, err := pool.Exec(t.Context(), `
			INSERT INTO user_activity (user_id, source, action) VALUES (8, 'server', $1)`, action)
		var dbErr *pgconn.PgError
		if !errors.As(err, &dbErr) || dbErr.Code != "23514" {
			t.Fatalf("ожидалось нарушение CHECK для %q, получено %v", action, err)
		}
	}

	// Занимаем оба соединения, чтобы проверить ограничение времени на их ожидание.
	for range 2 {
		conn, err := pool.Acquire(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Release()
	}
	start := time.Now()
	if err := recorder.Record(t.Context(), page); !errors.Is(err, context.DeadlineExceeded) || time.Since(start) > 2*time.Second {
		t.Fatalf("ожидание соединения заняло %s, ошибка %v", time.Since(start), err)
	}
}

func TestCleanupPostgres(t *testing.T) {
	pool := testPool(t)
	store := New(pool)
	ctx := t.Context()
	if _, err := pool.Exec(ctx, `
		INSERT INTO user_activity (user_id, source, action, occurred_at)
		SELECT 8, 'server', 'task.submit', now() - interval '721 hours'
		FROM generate_series(1, $1::integer)
		UNION ALL SELECT 17, 'browser', 'page.app.feed', now() - interval '719 hours'`, cleanupBatch+1); err != nil {
		t.Fatal(err)
	}
	for _, want := range []int64{cleanupBatch, 1, 0} {
		n, err := store.cleanup(ctx)
		if err != nil || n != want {
			t.Fatalf("удалено %d, ожидалось %d, ошибка %v", n, want, err)
		}
	}
	var fresh bool
	err := pool.QueryRow(ctx, "SELECT count(*) = 1 AND min(user_id) = 17 FROM user_activity").Scan(&fresh)
	if err != nil || !fresh {
		t.Fatalf("свежее событие должно сохраниться: %v", err)
	}
}
