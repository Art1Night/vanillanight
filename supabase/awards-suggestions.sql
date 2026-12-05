-- Заявки на свои номинации.
-- Выполнить один раз в Supabase → SQL Editor.

create table if not exists public.awards_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author text,
  title text not null,
  description text,
  status text not null default 'new',
  created_at timestamptz not null default now()
);

create index if not exists awards_suggestions_created_idx on public.awards_suggestions(created_at desc);

alter table public.awards_suggestions enable row level security;

drop policy if exists "awards_suggestions_insert_own" on public.awards_suggestions;
create policy "awards_suggestions_insert_own" on public.awards_suggestions
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "awards_suggestions_select_own" on public.awards_suggestions;
create policy "awards_suggestions_select_own" on public.awards_suggestions
  for select to authenticated
  using (auth.uid() = user_id);

grant select, insert on public.awards_suggestions to authenticated;
