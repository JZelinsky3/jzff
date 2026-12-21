-- League retention, 2026-12-21: 30 days after a plan lapses, not 6 months.
-- The rules live in src/lib/leagueRetention.ts; the weekly GitHub cleanup
-- (lib/cron/cleanup.ts) does the deleting.
--
-- Leagues already waiting were given dates 6 months after their owner's plan
-- ended. Move them to 30 days after it ended, but never sooner than 30 days
-- from today, so nobody whose dashboard showed a date months away loses a
-- league without a month's notice. (The lapse date is the old date minus
-- 6 months, which is how lib/stripe set it.)
update public.leagues
set grace_period_ends_at = greatest(
  grace_period_ends_at - interval '6 months' + interval '30 days',
  now() + interval '30 days'
)
where grace_period_ends_at is not null
  and platform in ('sleeper', 'espn');

-- NFL.com and Yahoo leagues can never be synced again (fantasy.nfl.com is
-- gone; Yahoo refuses the API), so they are kept and lose their date.
update public.leagues
set grace_period_ends_at = null
where grace_period_ends_at is not null
  and platform not in ('sleeper', 'espn');
