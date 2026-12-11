-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run again.

-- 1. Journal entries, one row per trade note
create table if not exists public.journal_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date        date not null default current_date,
  title       text not null default '',
  symbol      text not null default '',
  side        text not null default '' check (side in ('', 'Buy', 'Sell')),
  outcome     text not null default '' check (outcome in ('', 'Win', 'Loss', 'Breakeven')),
  notes       text not null default '',
  images      text[] not null default '{}', -- paths in the "screenshots" bucket
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists journal_entries_user_date
  on public.journal_entries (user_id, date desc);

grant select, insert, update, delete on public.journal_entries to authenticated;

-- Each trader can only see and change their own entries
alter table public.journal_entries enable row level security;

drop policy if exists "Own entries only" on public.journal_entries;
create policy "Own entries only" on public.journal_entries
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2. Private bucket for screenshots (max 5 MB each)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('screenshots', 'screenshots', false, 5242880, array['image/*'])
on conflict (id) do nothing;

-- Files are stored as <user id>/<file>; each trader can only touch their own folder
drop policy if exists "Own screenshots only" on storage.objects;
create policy "Own screenshots only" on storage.objects
  for all to authenticated
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);
