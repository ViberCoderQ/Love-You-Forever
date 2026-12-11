-- Love You Foreverr / Supabase Storage for photos, videos, gifs, and slideshow music
-- Run this once in the Supabase SQL Editor (Database -> SQL Editor -> New query).
-- Safe to re-run.

-- Files are saved under "<family_id>/<random-filename>.<ext>". Both buckets are public (so
-- <img>/<video>/<audio> tags just work with no sign-in needed to VIEW a file), but only a
-- signed-in member of that family can upload/replace/delete files inside their own family's
-- folder. Folder names are random UUIDs and filenames include a timestamp, so nobody could guess
-- another family's file URLs in practice -- same simplicity-vs-privacy tradeoff kid-zone-app
-- makes; ask if you'd rather have fully private (signed-URL) access instead.

insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('music', 'music', true)
on conflict (id) do nothing;

drop policy if exists "media: public read" on storage.objects;
create policy "media: public read" on storage.objects
  for select using (bucket_id = 'media');

drop policy if exists "media: family can upload" on storage.objects;
create policy "media: family can upload" on storage.objects
  for insert with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] in (select id::text from families where owner_id = auth.uid())
  );

drop policy if exists "media: family can update" on storage.objects;
create policy "media: family can update" on storage.objects
  for update using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] in (select id::text from families where owner_id = auth.uid())
  );

drop policy if exists "media: family can delete" on storage.objects;
create policy "media: family can delete" on storage.objects
  for delete using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] in (select id::text from families where owner_id = auth.uid())
  );

drop policy if exists "music: public read" on storage.objects;
create policy "music: public read" on storage.objects
  for select using (bucket_id = 'music');

drop policy if exists "music: family can upload" on storage.objects;
create policy "music: family can upload" on storage.objects
  for insert with check (
    bucket_id = 'music'
    and (storage.foldername(name))[1] in (select id::text from families where owner_id = auth.uid())
  );

drop policy if exists "music: family can update" on storage.objects;
create policy "music: family can update" on storage.objects
  for update using (
    bucket_id = 'music'
    and (storage.foldername(name))[1] in (select id::text from families where owner_id = auth.uid())
  );

drop policy if exists "music: family can delete" on storage.objects;
create policy "music: family can delete" on storage.objects
  for delete using (
    bucket_id = 'music'
    and (storage.foldername(name))[1] in (select id::text from families where owner_id = auth.uid())
  );
