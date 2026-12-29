-- +goose Up
-- Журнал каждого окружения хранится в его собственной БД. Срок хранения — 30 суток.
-- Имена действий и типов объектов задаёт сервер. Произвольных данных события нет.
CREATE TABLE user_activity (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    user_id     bigint NOT NULL CHECK (user_id > 0),
    source      text NOT NULL CHECK (source IN ('server', 'browser')),
    action      text NOT NULL CHECK (length(action) <= 80 AND action COLLATE "C" ~ '^[0-9]*[a-z][a-z0-9._]*$'),
    object_type text NOT NULL DEFAULT '' CHECK (length(object_type) <= 48 AND
                    (object_type = '' OR object_type COLLATE "C" ~ '^[0-9]*[a-z][a-z0-9._]*$')),
    object_id   bigint CHECK (object_id IS NULL OR (object_id > 0 AND object_type <> '')),
    status      smallint NOT NULL DEFAULT 0 CHECK (status = 0 OR status BETWEEN 100 AND 599),
    support_id  text NOT NULL DEFAULT '' CHECK (support_id = '' OR support_id COLLATE "C" ~ '^[0-9a-f]{32}$')
);

CREATE INDEX user_activity_time_idx ON user_activity (occurred_at, id);
CREATE INDEX user_activity_user_time_idx ON user_activity (user_id, occurred_at, id);

-- +goose Down
DROP TABLE user_activity;
