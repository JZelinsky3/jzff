-- Copies of the team logos ESPN managers upload themselves. ESPN serves those
-- only to a logged-in request, so the sync downloads each one with the
-- league's saved login and keeps a public copy here. See lib/ingest/espnLogos.ts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('espn-logos', 'espn-logos', true, 2097152, array['image/webp', 'image/png', 'image/jpeg', 'image/gif'])
on conflict (id) do nothing;
