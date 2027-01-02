-- +goose Up
-- Bounded, newest-first scans for risk.sql. Cookie hashes stay out of these indexes.
CREATE INDEX user_devices_seen_idx ON user_devices (last_seen_at DESC);
CREATE INDEX social_youtube_refresh_idx ON social_accounts (refreshed_at DESC, id DESC)
    WHERE platform = 'youtube' AND status = 'verified' AND views IS NOT NULL;
CREATE INDEX user_activity_server_time_idx ON user_activity (occurred_at DESC, id DESC)
    WHERE source = 'server';

-- +goose Down
DROP INDEX user_activity_server_time_idx;
DROP INDEX social_youtube_refresh_idx;
DROP INDEX user_devices_seen_idx;
