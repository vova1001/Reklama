package storage

import (
	"os"
	"testing"
)

// TestPrivateBucket exercises the application's own signing and object paths
// against the disposable bucket provisioned by deploy/check-edge.sh.
func TestPrivateBucket(t *testing.T) {
	endpoint := os.Getenv("DEALDO_TEST_S3")
	if endpoint == "" {
		t.Skip("requires disposable S3")
	}
	s := NewS3(endpoint, "dealdo-test", "us-east-1", os.Getenv("STORAGE_ACCESS_KEY"), os.Getenv("STORAGE_SECRET_KEY"))
	ctx := t.Context()
	const key = "media/test/128.webp"
	if err := s.Put(ctx, key, "image/webp", []byte("dealdo")); err != nil {
		t.Fatal(err)
	}
	got, err := s.Get(ctx, key)
	if err != nil || string(got.Data) != "dealdo" || got.ContentType != "image/webp" {
		t.Fatalf("read object: %v, type %s", err, got.ContentType)
	}
	if err := s.Delete(ctx, []string{key}); err != nil {
		t.Fatal(err)
	}
}
