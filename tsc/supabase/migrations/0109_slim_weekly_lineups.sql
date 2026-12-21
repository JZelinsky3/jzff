-- Slim weekly_lineups: drop the surrogate id and the row timestamps.
--
-- weekly_lineups is about 83% of the database (424 of 509 MB on
-- 2026-12-21, 1.43M rows), on a Supabase free plan whose cap is 500 MB.
--
--   * id (uuid) and its primary-key index (63 MB) did nothing. Every write
--     upserts on (season_id, week, manager_id, player_external_id), which
--     is already a NOT NULL unique constraint and is the row's real key.
--     The only readers of id used it as a paging sort; they now sort by that
--     key instead (report/build.ts, minigames/multiverseDeal.ts, hub/data.ts).
--   * created_at / updated_at (0064) were for "did a sync change this
--     league?" forensics. Lineups are deleted and re-inserted per season on
--     every ingest, so on this table they only ever said "last synced",
--     which league_sources.last_synced_at already records. matchups, drafts
--     and draft_picks keep theirs.
--
-- DROP COLUMN only marks the columns dead; VACUUM FULL (run separately, it
-- can't run in a transaction) rewrites the table to actually free the space.
-- It locks the table for about a minute: run it when nothing is syncing.

alter table public.weekly_lineups drop constraint weekly_lineups_pkey;
alter table public.weekly_lineups drop column id;

drop trigger if exists weekly_lineups_updated_at on public.weekly_lineups;
alter table public.weekly_lineups drop column created_at;
alter table public.weekly_lineups drop column updated_at;

notify pgrst, 'reload schema';

-- Then, on its own:
--   vacuum full public.weekly_lineups;
