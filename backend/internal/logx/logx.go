// Package logx — структурный журнал: request_id из контекста попадает в каждую запись *Context.
package logx

import (
	"context"
	"log/slog"
)

type ctxKey struct{}

// WithRequestID кладёт id запроса в контекст.
func WithRequestID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, ctxKey{}, id)
}

// RequestID — id запроса из контекста.
func RequestID(ctx context.Context) string {
	id, _ := ctx.Value(ctxKey{}).(string)
	return id
}

type supportKey struct{}

// WithSupportID связывает события одного запроса с кодом из заголовка ответа.
func WithSupportID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, supportKey{}, id)
}

// Handler добавляет request_id и support_id к записям, сделанным через slog.*Context.
type Handler struct{ slog.Handler }

// NewHandler оборачивает обработчик журнала.
func NewHandler(h slog.Handler) *Handler { return &Handler{Handler: h} }

// Handle добавляет идентификаторы запроса.
func (h *Handler) Handle(ctx context.Context, r slog.Record) error {
	if id := RequestID(ctx); id != "" {
		r.AddAttrs(slog.String("request_id", id))
	}
	if id, _ := ctx.Value(supportKey{}).(string); id != "" {
		r.AddAttrs(slog.String("support_id", id))
	}
	return h.Handler.Handle(ctx, r)
}

// WithAttrs сохраняет обёртку.
func (h *Handler) WithAttrs(a []slog.Attr) slog.Handler { return &Handler{h.Handler.WithAttrs(a)} }

// WithGroup сохраняет обёртку.
func (h *Handler) WithGroup(n string) slog.Handler { return &Handler{h.Handler.WithGroup(n)} }
