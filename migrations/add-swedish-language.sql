-- Preserves all existing song rows; re-runnable.
-- Allows Swedish songs alongside the existing English and Russian languages.
begin;
alter table public.songs drop constraint if exists songs_language_check;
alter table public.songs add constraint songs_language_check
  check (language in ('en', 'ru', 'sv'));
commit;
