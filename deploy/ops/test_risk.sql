-- Only for CI's disposable, migrated PostgreSQL. The CI step substitutes the
-- exact production query below. Roll back fixture rows even on success.
BEGIN;
SET LOCAL statement_timeout = '8s';
SET LOCAL search_path = pg_catalog;
INSERT INTO public.users (id) OVERRIDING SYSTEM VALUE
SELECT id FROM generate_series(810001, 810050) AS id;

-- Around the thresholds, check that unrelated users, missing objects, browser
-- activity, stale records and a burst spanning multiple IDs cannot inflate counts.
INSERT INTO public.user_activity (user_id, source, action, status, occurred_at)
SELECT uid, src, op, code, now() - age
FROM (VALUES
    (810001, 'server', 'admin.access_denied', 404, interval '1 minute', 5),
    (810002, 'server', 'admin.mfa.verify', 400, interval '2 minutes', 4),
    (810002, 'server', 'admin.mfa.confirm', 429, interval '1 minute', 1),
    (810003, 'server', 'admin.access_denied', 404, interval '1 minute', 4),
    (810003, 'server', 'admin.access_denied', 404, interval '5 minutes', 1),
    (810003, 'server', 'admin.access_denied', 404, interval '-1 minute', 1),
    (810003, 'browser', 'admin.access_denied', 404, interval '1 minute', 10),
    (810003, 'server', 'admin.review.claim', 404, interval '1 minute', 10),
    (810004, 'server', 'admin.mfa.verify', 200, interval '1 minute', 9),
    (810005, 'server', 'admin.mfa.verify', 400, interval '1 minute', 4)
) AS fixture(uid, src, op, code, age, amount)
CROSS JOIN LATERAL generate_series(1, amount);

INSERT INTO public.user_activity (user_id, source, action, object_type, object_id, status)
SELECT uid, 'server', op, 'task', item, code
FROM (VALUES
    (810006, 'task.create', 201, 8), (810006, 'task.submit', 200, 8),
    (810007, 'task.update', 404, 10), (810007, 'task.delete', 403, 10),
    (810008, 'task.create', 201, 7), (810008, 'task.submit', 500, 10),
    (810008, 'task.update', 404, 9)
) AS fixture(uid, op, code, amount)
CROSS JOIN LATERAL generate_series(1, amount) AS item;

INSERT INTO public.complaints (reporter_id, subject, subject_id, target_user_id, reason)
SELECT 810009, 'user', target, target, 'spam' FROM generate_series(810010, 810019) AS target;
INSERT INTO public.complaints (reporter_id, subject, subject_id, target_user_id, reason, status, created_at)
VALUES
    (810020, 'user', 810010, 810010, 'fraud', 'open', now()),
    (810020, 'task', 1,      810010, 'fake',  'open', now()),
    (810021, 'user', 810010, 810010, 'fake',  'open', now()),
    (810022, 'user', 810010, 810010, 'spam',  'dismissed', now()),
    (810023, 'user', 810010, 810010, 'other', 'open', now()),
    (810024, 'user', 810010, 810010, 'spam',  'open', now() - interval '1 hour');

INSERT INTO public.user_devices (user_id, device_hash)
SELECT 810025, decode(repeat('0' || n, 32), 'hex') FROM generate_series(1, 4) AS n;
INSERT INTO public.user_devices (user_id, device_hash, first_seen_at, last_seen_at)
SELECT uid, decode(repeat('ab', 32), 'hex'), now() - interval '1 day',
       CASE WHEN uid = 810031 THEN now() - interval '2 hours' ELSE now() END
FROM generate_series(810026, 810031) AS uid;
-- Old cookies used again are not newly seen browsers.
INSERT INTO public.user_devices (user_id, device_hash, first_seen_at)
SELECT 810032, decode(repeat('1' || n, 32), 'hex'), now() - interval '1 day'
FROM generate_series(1, 5) AS n;

INSERT INTO public.social_accounts
    (id, user_id, platform, external_id, kind, status, method, views, videos, refreshed_at)
OVERRIDING SYSTEM VALUE
SELECT uid, uid, 'youtube', 'fixture', 'channel', state, 'oauth', total, videos, now()
FROM (VALUES
    (810033, 'verified', 12500, 2), (810034, 'verified', 12500, 3),
    (810035, 'verified', 12499, 2), (810036, 'failed', 20000, 2),
    (810037, 'verified', 50000, 2), (810038, 'verified', 25000, 2)
) AS fixture(uid, state, total, videos);
INSERT INTO public.social_stats_history (account_id, at, views, videos)
SELECT id, now(), views, videos FROM public.social_accounts WHERE id BETWEEN 810033 AND 810038;
INSERT INTO public.social_stats_history (account_id, at, views, videos)
SELECT uid, now() - interval '24 hours', 2500, 2 FROM generate_series(810033, 810036) AS uid;
INSERT INTO public.social_stats_history (account_id, at, views, videos)
VALUES (810037, now() - interval '31 hours', 2500, 2);

CREATE TEMP TABLE detected AS
-- RISK_QUERY

CREATE TEMP TABLE expected (rule text, user_id bigint, hits bigint);
INSERT INTO expected VALUES
    ('admin_denied', 810001, 5), ('mfa_denied', 810002, 5),
    ('task_burst', 810006, 8), ('task_probe', 810007, 10),
    ('complaint_burst', 810009, 10), ('reported', 810010, 3),
    ('login_spread', 810025, 4), ('views_spike', 810033, 10000);
INSERT INTO expected SELECT 'shared_client', uid, 5 FROM generate_series(810026, 810030) AS uid;

DO $$
BEGIN
    IF EXISTS (
        (TABLE expected EXCEPT ALL SELECT * FROM detected WHERE user_id BETWEEN 810001 AND 810050)
        UNION ALL
        (SELECT * FROM detected WHERE user_id BETWEEN 810001 AND 810050 EXCEPT ALL TABLE expected)
    ) THEN
        RAISE EXCEPTION 'Unexpected risk detection results: %',
            (SELECT json_agg(d) FROM detected d WHERE user_id BETWEEN 810001 AND 810050);
    END IF;
END $$;
ROLLBACK;
