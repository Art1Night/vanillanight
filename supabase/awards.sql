-- VanillaNight Awards · Supabase schema
-- Выполнить в Supabase → SQL Editor → New query → Run.

create table if not exists public.awards_settings (
  id smallint primary key default 1 check (id = 1),
  title text not null default 'Премия VanillaNight',
  season text not null default 'Сезон 4',
  voting_open boolean not null default true,
  results_visible boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.awards_settings (id, title, season, voting_open, results_visible)
values (1, 'Премия VanillaNight', 'Сезон 4', true, false)
on conflict (id) do nothing;

create table if not exists public.awards_nominations (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  description text,
  sort integer not null default 0,
  active boolean not null default true
);

create table if not exists public.awards_candidates (
  id uuid primary key default gen_random_uuid(),
  nomination_id uuid not null references public.awards_nominations(id) on delete cascade,
  name text not null,
  note text,
  avatar_url text,
  sort integer not null default 0,
  active boolean not null default true
);

create table if not exists public.awards_votes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nomination_id uuid not null references public.awards_nominations(id) on delete cascade,
  candidate_id uuid not null references public.awards_candidates(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, nomination_id)
);

create index if not exists awards_candidates_nomination_idx on public.awards_candidates(nomination_id);
create index if not exists awards_votes_nomination_idx on public.awards_votes(nomination_id);
create index if not exists awards_votes_user_idx on public.awards_votes(user_id);

alter table public.awards_settings enable row level security;
alter table public.awards_nominations enable row level security;
alter table public.awards_candidates enable row level security;
alter table public.awards_votes enable row level security;

-- Настройки читаются всеми, меняются только через dashboard/service_role.
drop policy if exists "awards_settings_read" on public.awards_settings;
create policy "awards_settings_read" on public.awards_settings
  for select using (true);

-- Номинации и кандидаты видны всем, если активны.
drop policy if exists "awards_nominations_read" on public.awards_nominations;
create policy "awards_nominations_read" on public.awards_nominations
  for select using (active = true);

drop policy if exists "awards_candidates_read" on public.awards_candidates;
create policy "awards_candidates_read" on public.awards_candidates
  for select using (active = true);

-- Голоса: пользователь видит и меняет только свой голос.
drop policy if exists "awards_votes_select_own" on public.awards_votes;
create policy "awards_votes_select_own" on public.awards_votes
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "awards_votes_insert_own" on public.awards_votes;
create policy "awards_votes_insert_own" on public.awards_votes
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.awards_settings s where s.id = 1 and s.voting_open)
    and exists (
      select 1
      from public.awards_candidates c
      join public.awards_nominations n on n.id = c.nomination_id
      where c.id = candidate_id
        and c.nomination_id = nomination_id
        and c.active = true
        and n.active = true
    )
  );

drop policy if exists "awards_votes_update_own" on public.awards_votes;
create policy "awards_votes_update_own" on public.awards_votes
  for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.awards_settings s where s.id = 1 and s.voting_open)
    and exists (
      select 1
      from public.awards_candidates c
      join public.awards_nominations n on n.id = c.nomination_id
      where c.id = candidate_id
        and c.nomination_id = nomination_id
        and c.active = true
        and n.active = true
    )
  );

drop policy if exists "awards_votes_delete_own" on public.awards_votes;
create policy "awards_votes_delete_own" on public.awards_votes
  for delete to authenticated
  using (
    auth.uid() = user_id
    and exists (select 1 from public.awards_settings s where s.id = 1 and s.voting_open)
  );

-- Результаты отдаются только когда results_visible = true.
create or replace function public.awards_results()
returns table (nomination_id uuid, candidate_id uuid, votes bigint)
language sql
security definer
set search_path = public
as $$
  select v.nomination_id, v.candidate_id, count(*)::bigint as votes
  from public.awards_votes v
  where exists (
    select 1 from public.awards_settings s
    where s.id = 1 and s.results_visible = true
  )
  group by v.nomination_id, v.candidate_id;
$$;

grant select on public.awards_settings, public.awards_nominations, public.awards_candidates to anon, authenticated;
grant select, insert, update, delete on public.awards_votes to authenticated;
grant execute on function public.awards_results() to anon, authenticated;

-- Базовые номинации. Кандидатов добавляй в Table Editor.
insert into public.awards_nominations (slug, title, description, sort)
values
  ('moderator', 'Модератор года', 'За лучшую модерацию, помощь игрокам и спокойствие в конфликтах.', 1),
  ('media', 'Медиа года', 'Участвуют те, кто провёл от четырёх стримов по проекту и сделал медиа вокруг VanillaNight заметнее.', 2),
  ('player', 'Игрок года', 'Учитываются как игроки из топ-онлайна сервера, так и те, кто просто сделал сезон ярче: вклад, атмосфера и активность.', 3),
  ('lady', 'Леди года', 'Девушки сервера: за стиль, атмосферу и активность в сообществе.', 4),
  ('cheboksar', 'Чебоксар года', 'Человек-мем сезона. Самый легендарный персонаж.', 5),
  ('nextgen', 'Next Gen', 'Те, кто начал играть с этого сезона и уже стал своим.', 6),
  ('oldgen', 'Old Gen', 'Те, кто играет с первого сезона и помнит сервер с самого начала.', 7)
on conflict (slug) do update
set title = excluded.title,
    description = excluded.description,
    sort = excluded.sort,
    active = true;
