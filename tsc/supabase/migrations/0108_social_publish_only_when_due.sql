-- Social publisher: call Vercel only when something is due.
--
-- 0074 had pg_cron call /api/cron/social-publish/ every hour, all 24 of them,
-- and GitHub Actions called it 15 more times a day. That is 39 Vercel
-- function calls a day for about four posts, on a Hobby plan that paused the
-- site for CPU on 2026-11-19 and again on 2026-12-21.
--
-- The job still wakes every hour at :02, but the check runs here in Postgres
-- (free) and the HTTP call only goes out when publishDue would have work:
--   * a queued post whose slot has come, or
--   * a sent puzzle post whose answer reply is due (2 hours after it went
--     out, within 2 days; mirrors postAnswers in lib/social/publish.ts).
-- A queued post that keeps failing stays due until it sends or expires, so
-- retries still happen on the hour.
--
-- GitHub's hourly social schedule was removed in the same change, so this is
-- the only scheduler. The Vault secret 'cron_secret' from 0074 is reused.

select cron.unschedule('social-publish')
where exists (select 1 from cron.job where jobname = 'social-publish');

select cron.schedule(
  'social-publish',
  '2 * * * *',
  $$
  select net.http_get(
    url := 'https://thesundaychronicle.app/api/cron/social-publish/',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 120000
  )
  where exists (
    select 1 from public.social_posts
    where status = 'queued' and scheduled_at <= now()
  ) or exists (
    select 1 from public.social_posts
    where status in ('sent', 'partial')
      and params->'answer' is not null
      and params->'answered' is null
      and sent_at <= now() - interval '2 hours'
      and sent_at >= now() - interval '2 days'
  );
  $$
);

-- Check: calls now appear in net._http_response only in hours with a post.
--   select status_code, left(content::text, 200), created from net._http_response
--   order by created desc limit 10;
