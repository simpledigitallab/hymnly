-- Hymnly cloud library schema.
-- Safe to re-run: creates/updates tables, indexes, policies and triggers only.
-- Does not import, change lyrics, or delete rows. It may add/backfill technical metadata.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 180),
  language text not null constraint songs_language_check check (language in ('en', 'ru', 'sv')),
  sections jsonb not null check (
    case
      when jsonb_typeof(sections) = 'array'
        then jsonb_array_length(sections) between 1 and 40
      else false
    end
  ),
  license text not null default 'user-provided',
  is_published boolean not null default false,
  revision integer not null default 1 check (revision > 0),
  content_hash text not null default '',
  updated_at timestamptz not null default now()
);

-- Expand the original language constraint without changing existing rows.
begin;
alter table public.songs drop constraint if exists songs_language_check;
alter table public.songs add constraint songs_language_check check (language in ('en', 'ru', 'sv'));
commit;

alter table public.songs add column if not exists content_hash text not null default '';
alter table public.songs add column if not exists revision integer not null default 1;
alter table public.songs add column if not exists updated_at timestamptz not null default now();

create or replace function public.hymnly_prepare_song()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.title, new.language, new.sections) is distinct from (old.title, old.language, old.sections) then
      new.revision := old.revision + 1;
      new.updated_at := clock_timestamp();
    else
      new.revision := old.revision;
      new.updated_at := old.updated_at;
    end if;
  else
    new.revision := 1;
    new.updated_at := coalesce(new.updated_at, clock_timestamp());
  end if;

  if jsonb_typeof(new.sections) is distinct from 'array' then
    raise exception 'Song sections must be an array containing 1 to 40 entries';
  end if;

  if jsonb_array_length(new.sections) < 1 or jsonb_array_length(new.sections) > 40 then
    raise exception 'Song sections must be an array containing 1 to 40 entries';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(new.sections) as item(value)
    where jsonb_typeof(value) is distinct from 'object'
      or jsonb_typeof(value->'type') is distinct from 'string'
      or coalesce(char_length(btrim(value->>'type')), 0) not between 1 and 40
      or jsonb_typeof(value->'text') is distinct from 'string'
      or coalesce(char_length(btrim(value->>'text')), 0) not between 1 and 12000
  ) then
    raise exception 'Each song section needs a label and text within the allowed length';
  end if;

  new.content_hash := encode(
    extensions.digest(
      convert_to(
        jsonb_build_object(
          'title', btrim(new.title),
          'language', new.language,
          'sections', new.sections
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );
  return new;
end;
$$;

drop trigger if exists hymnly_prepare_song_before_write on public.songs;
create trigger hymnly_prepare_song_before_write
before insert or update on public.songs
for each row execute function public.hymnly_prepare_song();

update public.songs set content_hash = '' where content_hash = '';

create unique index if not exists songs_owner_content_hash_unique
  on public.songs (owner_id, content_hash)
  where owner_id is not null;
create index if not exists songs_published_title_idx
  on public.songs (title)
  where is_published = true;

alter table public.songs enable row level security;

drop policy if exists "Hymnly songs are visible to their owner or everyone when published" on public.songs;
create policy "Hymnly songs are visible to their owner or everyone when published"
  on public.songs for select
  using (is_published = true or owner_id = (select auth.uid()));

drop policy if exists "Hymnly users can add private songs" on public.songs;
create policy "Hymnly users can add private songs"
  on public.songs for insert
  with check (
    owner_id = (select auth.uid())
    and is_published = false
    and license = 'user-provided'
  );

drop policy if exists "Hymnly users can update their private songs" on public.songs;
create policy "Hymnly users can update their private songs"
  on public.songs for update
  using (owner_id = (select auth.uid()) and is_published = false)
  with check (
    owner_id = (select auth.uid())
    and is_published = false
    and license = 'user-provided'
  );

drop policy if exists "Hymnly users can delete their private songs" on public.songs;
create policy "Hymnly users can delete their private songs"
  on public.songs for delete
  using (owner_id = (select auth.uid()) and is_published = false);

grant select on public.songs to anon, authenticated;
grant insert, update, delete on public.songs to authenticated;

-- Published, rights-cleared catalog entries are added by a trusted project owner.
-- The browser app can never publish songs; user submissions remain private.
