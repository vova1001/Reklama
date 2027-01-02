package repository

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"time"

	"github.com/redis/go-redis/v9"

	"ohvat/backend/internal/domain"
)

// NewAuthWithRedis keeps expiring credentials in Redis. PostgreSQL holds
// independent references for transactional revocation, MFA and OTP attempts.
// A nil client explicitly selects the legacy PostgreSQL-only deployment.
func NewAuthWithRedis(db DB, client *redis.Client) *Auth {
	r := NewAuth(db)
	r.rdb = client
	return r
}

func newReference() []byte {
	ref := make([]byte, 32)
	_, _ = rand.Read(ref)
	return ref
}

func sessionKey(hash []byte) string {
	return "ohvat:auth:session:" + hex.EncodeToString(hash)
}

func codeKey(ref []byte) string {
	return "ohvat:auth:code:" + hex.EncodeToString(ref)
}

// Write before SQL. A failed transaction leaves only an unusable TTL key.
func (r *Auth) putTicket(ctx context.Context, key string, value []byte, expires time.Time) error {
	ttl := time.Until(expires)
	if ttl <= 0 {
		return domain.ErrNotFound
	}
	ok, err := r.rdb.SetNX(ctx, key, value, ttl).Result()
	if err != nil {
		return err
	}
	if !ok {
		return domain.ErrConflict
	}
	return nil
}

func (r *Auth) ticket(ctx context.Context, key string) ([]byte, error) {
	value, err := r.rdb.Get(ctx, key).Bytes()
	if errors.Is(err, redis.Nil) {
		return nil, domain.ErrNotFound
	}
	return value, err
}

func (r *Auth) sessionRef(ctx context.Context, hash []byte) ([]byte, error) {
	if r.rdb == nil {
		return hash, nil
	}
	return r.ticket(ctx, sessionKey(hash))
}
