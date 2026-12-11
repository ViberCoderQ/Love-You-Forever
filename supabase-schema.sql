-- Love You Foreverr / Supabase schema
-- Run this once in the Supabase SQL Editor (Database -> SQL Editor -> New query).
-- Safe to re-run: uses "if not exists" / "or replace" where possible.

create extension if not exists pgcrypto;

-- ---------- families: the one shared login every parent in the house signs into ----------
create table if not exists families (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null default 'Our Family',
  last_backup_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- children: one row per child this family is keeping a memento journal for ----------
create table if not exists children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  name text not null,
  birthdate date,
  avatar_path text, -- storage path in the "media" bucket, same convention as media.storage_path
  created_at timestamptz not null default now()
);

-- ---------- media: every photo/video/gif this family has uploaded for a child ----------
-- Shared by the gallery (grouped by age, see taken_at) and by notes (a note's body can reference
-- a media row's id inline, so one upload can appear both standalone in the gallery and embedded
-- partway through a note's text -- "anywhere in the note, like a newspaper").
create table if not exists media (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  child_id uuid not null references children(id) on delete cascade,
  type text not null check (type in ('photo', 'video', 'gif')),
  storage_path text not null,
  caption text,
  taken_at date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists media_child_idx on media (child_id, taken_at);

-- ---------- notes: the actual letters/milestones/etc written to a child ----------
-- body is an ordered jsonb array of blocks, e.g.
--   [{"type":"text","text":"Dear Avery,"}, {"type":"media","media_id":"..."}, {"type":"text","text":"more..."}]
-- which is what lets photos/videos go anywhere in the note instead of only at the top or bottom.
create table if not exists notes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  child_id uuid not null references children(id) on delete cascade,
  author_name text,
  title text not null default '',
  category text not null default 'Note' check (category in ('Note', 'Milestone', 'Special Moment', 'Congratulations', 'Just Because')),
  body jsonb not null default '[]'::jsonb,
  unlock_date date, -- null = visible right away; otherwise sealed until this date
  created_at timestamptz not null default now()
);
create index if not exists notes_child_idx on notes (child_id, created_at);

-- ---------- slideshow_tracks: music a parent uploaded to play behind a birthday slideshow ----------
create table if not exists slideshow_tracks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  child_id uuid not null references children(id) on delete cascade,
  title text not null default '',
  storage_path text not null,
  created_at timestamptz not null default now()
);

-- ================= Row Level Security =================
-- Every table is scoped to "rows whose family_id belongs to the signed-in parent", same pattern
-- as kid-zone-app. Any parent who signs into the one shared family account sees everything.

alter table families enable row level security;
alter table children enable row level security;
alter table media enable row level security;
alter table notes enable row level security;
alter table slideshow_tracks enable row level security;

drop policy if exists "family: owner full access" on families;
create policy "family: owner full access" on families
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "children: family access" on children;
create policy "children: family access" on children
  for all using (family_id in (select id from families where owner_id = auth.uid()))
  with check (family_id in (select id from families where owner_id = auth.uid()));

drop policy if exists "media: family access" on media;
create policy "media: family access" on media
  for all using (family_id in (select id from families where owner_id = auth.uid()))
  with check (family_id in (select id from families where owner_id = auth.uid()));

drop policy if exists "notes: family access" on notes;
create policy "notes: family access" on notes
  for all using (family_id in (select id from families where owner_id = auth.uid()))
  with check (family_id in (select id from families where owner_id = auth.uid()));

drop policy if exists "slideshow_tracks: family access" on slideshow_tracks;
create policy "slideshow_tracks: family access" on slideshow_tracks
  for all using (family_id in (select id from families where owner_id = auth.uid()))
  with check (family_id in (select id from families where owner_id = auth.uid()));

-- ================= Table grants =================
-- RLS policies only take effect once the role already has base table privileges. Tables made
-- via raw SQL don't get those grants automatically the way Supabase's Table Editor UI would.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

notify pgrst, 'reload schema';
