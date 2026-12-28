package repository_test

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"

	"ohvat/backend/internal/domain"
	"ohvat/backend/internal/repository"
)

func TestRedisAuth(t *testing.T) {
	url := os.Getenv("TEST_REDIS_URL")
	if url == "" {
		t.Skip("TEST_REDIS_URL unset")
	}
	opt, err := redis.ParseURL(url)
	if err != nil {
		t.Fatal(err)
	}
	ctx := t.Context()
	client := redis.NewClient(opt)
	defer func() { _ = client.Close() }()
	pool := testPool(t)
	r := repository.NewAuthWithRedis(pool, client)
	email := "redis@example.org"
	u, err := r.CreateUserWithIdentity(ctx, domain.NewUser{Name: "Redis", Email: email},
		domain.Identity{Provider: "email", Subject: email, Email: email})
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC().Truncate(time.Microsecond)
	exp := now.Add(time.Minute)
	hash := []byte(rand.Text())
	key := "ohvat:auth:session:" + hex.EncodeToString(hash)
	if err := r.CreateSession(ctx, u.ID, hash, exp); err != nil {
		t.Fatal(err)
	}
	if ttl := client.PTTL(ctx, key).Val(); ttl <= 0 || ttl > time.Minute {
		t.Fatalf("session TTL %v", ttl)
	}
	if got, err := r.SessionUser(ctx, hash, now); err != nil || got.ID != u.ID {
		t.Fatalf("session %v %v", got.ID, err)
	}
	if _, err := repository.NewAuth(pool).SessionUser(ctx, hash, now); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("SQL bypass: %v", err)
	}
	if err := r.SetSessionMFA(ctx, hash, now, now); err != nil {
		t.Fatal(err)
	}
	if at, err := r.SessionMFA(ctx, hash, now); err != nil || at == nil || !at.Equal(now) {
		t.Fatalf("MFA %v %v", at, err)
	}
	if err := r.DeleteSession(ctx, hash); err != nil || client.Exists(ctx, key).Val() != 0 {
		t.Fatalf("logout %v", err)
	}
	if err := r.CreateSession(ctx, u.ID, hash, exp); err != nil {
		t.Fatal(err)
	}
	if err := client.Del(ctx, key).Err(); err != nil {
		t.Fatal(err)
	}
	if _, err := r.SessionUser(ctx, hash, now); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("missing Redis ticket %v", err)
	}
	hash = []byte(rand.Text())
	if err := r.CreateSession(ctx, u.ID, hash, exp); err != nil {
		t.Fatal(err)
	}
	if _, err := r.DeleteUserSessions(ctx, u.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := r.SessionUser(ctx, hash, now); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("revoked session %v", err)
	}
	if err := r.CreateCode(ctx, domain.NewLoginCode{Email: email, CodeHash: hash, CreatedAt: now, ExpiresAt: exp}); err != nil {
		t.Fatal(err)
	}
	code, err := r.ActiveCode(ctx, email, now)
	if err != nil || !bytes.Equal(code.CodeHash, hash) {
		t.Fatalf("code %v", err)
	}
	if ok, err := r.ConsumeCode(ctx, code.ID, now); err != nil || !ok {
		t.Fatalf("consume %v", err)
	}
	if _, err := r.ActiveCode(ctx, email, now); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("replayed code %v", err)
	}
}
