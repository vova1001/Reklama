-- PostgreSQL 16. One read-only snapshot per environment. Run with a statement
-- timeout. Only fixed rule names, internal account IDs and counts leave the DB.
-- These are leads for manual review, never proof of abuse or grounds for a ban.
WITH actions AS MATERIALIZED (
    SELECT user_id, action, object_type, object_id, status
    FROM public.user_activity
    WHERE source = 'server' AND user_id > 0
      AND occurred_at > now() - interval '5 minutes' AND occurred_at <= now()
    ORDER BY occurred_at DESC, id DESC
    LIMIT 50000
), reports AS MATERIALIZED (
    SELECT reporter_id, target_user_id, reason, created_at
    FROM public.complaints
    WHERE status = 'open' AND reporter_id <> target_user_id
      AND reporter_id > 0 AND target_user_id > 0
      AND created_at > now() - interval '1 hour' AND created_at <= now()
    ORDER BY created_at DESC, id DESC
    LIMIT 10000
), devices AS MATERIALIZED (
    -- The primary key is (user_id, device_hash). Count browser cookies, not IPs.
    -- A shared browser can be legitimate. Clearing cookies creates new hashes.
    SELECT user_id, first_seen_at, device_hash
    FROM public.user_devices
    WHERE last_seen_at > now() - interval '1 hour' AND last_seen_at <= now()
      AND user_id > 0 AND octet_length(device_hash) = 32
    ORDER BY last_seen_at DESC
    LIMIT 20000
), channels AS (
    SELECT id, user_id, refreshed_at, views, videos
    FROM public.social_accounts
    WHERE platform = 'youtube' AND status = 'verified' AND views IS NOT NULL
      AND refreshed_at > now() - interval '1 hour' AND refreshed_at <= now()
      AND user_id > 0
    ORDER BY refreshed_at DESC, id DESC
    LIMIT 2000
), signals(rule, user_id, hits) AS (
    -- Only count explicit denials from requireStaff, not missing admin objects.
    SELECT 'admin_denied', user_id, count(*)
    FROM actions WHERE action = 'admin.access_denied' AND status = 404
    GROUP BY user_id HAVING count(*) >= 5
    UNION ALL
    SELECT 'mfa_denied', user_id, count(*)
    FROM actions WHERE action IN ('admin.mfa.verify', 'admin.mfa.confirm')
      AND status IN (400, 401, 403, 422, 429)
    GROUP BY user_id HAVING count(*) >= 5
    UNION ALL
    SELECT 'task_burst', user_id, count(DISTINCT object_id)
    FROM actions WHERE action IN ('task.create', 'task.submit')
      AND object_type = 'task' AND status BETWEEN 200 AND 299
    GROUP BY user_id HAVING count(DISTINCT object_id) >= 8
    UNION ALL
    SELECT 'task_probe', user_id, count(DISTINCT object_id)
    FROM actions WHERE action LIKE 'task.%' AND object_type = 'task' AND status IN (403, 404)
    GROUP BY user_id HAVING count(DISTINCT object_id) >= 10
    UNION ALL
    SELECT 'complaint_burst', reporter_id, count(DISTINCT target_user_id)
    FROM reports WHERE created_at > now() - interval '10 minutes'
    GROUP BY reporter_id HAVING count(DISTINCT target_user_id) >= 10
    UNION ALL
    SELECT 'reported', target_user_id, count(DISTINCT reporter_id)
    FROM reports WHERE reason IN ('fraud', 'spam', 'fake')
    GROUP BY target_user_id HAVING count(DISTINCT reporter_id) >= 3
    UNION ALL
    SELECT 'login_spread', user_id, count(*)
    FROM devices WHERE first_seen_at > now() - interval '1 hour' AND first_seen_at <= now()
    GROUP BY user_id HAVING count(*) >= 4
    UNION ALL
    SELECT 'shared_client', user_id, max(n)
    FROM (SELECT user_id, count(*) OVER (PARTITION BY device_hash) AS n FROM devices) AS shared
    WHERE n >= 5 GROUP BY user_id
    UNION ALL
    -- Official channel totals can also spike organically. Compare only adjacent
    -- measurements, no more than one normal sync cycle apart, no new uploads.
    SELECT 'views_spike', c.user_id, max(c.views - prev.views)
    FROM channels c
    CROSS JOIN LATERAL (
        SELECT h.views, h.videos FROM public.social_stats_history h
        WHERE h.account_id = c.id AND h.at < c.refreshed_at
          AND h.at >= c.refreshed_at - interval '30 hours'
        ORDER BY h.at DESC LIMIT 1
    ) AS prev
    WHERE prev.views > 0 AND c.views > 0 AND c.videos = prev.videos
      AND c.views::numeric >= 5 * prev.views::numeric
      AND c.views::numeric - prev.views::numeric >= 10000
    GROUP BY c.user_id
)
SELECT rule, user_id, hits FROM signals
ORDER BY CASE rule WHEN 'admin_denied' THEN 1 WHEN 'mfa_denied' THEN 2
                   WHEN 'reported' THEN 3 ELSE 4 END,
         rule, hits DESC, user_id
LIMIT 100;
