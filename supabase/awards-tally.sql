-- Итоги премии: удобное представление для Supabase SQL Editor.
-- Выполнить один раз. На сайте ничего не меняет.

create or replace view public.awards_tally
with (security_invoker = true)
as
select
  n.id as nomination_id,
  n.title as nomination,
  n.sort as nomination_sort,
  c.id as candidate_id,
  c.name as candidate,
  c.sort as candidate_sort,
  count(v.id)::int as votes
from public.awards_nominations n
join public.awards_candidates c
  on c.nomination_id = n.id and c.active = true
left join public.awards_votes v
  on v.candidate_id = c.id
where n.active = true
group by n.id, n.title, n.sort, c.id, c.name, c.sort;

-- Представление только для администрации: не отдаём через публичный API.
revoke all on public.awards_tally from anon, authenticated;

-- Все голоса по номинациям:
-- select * from public.awards_tally order by nomination_sort, votes desc, candidate;

-- Победители (при равенстве голосов будет несколько строк с rank = 1):
-- select nomination, candidate, votes
-- from (
--   select t.*, rank() over (partition by nomination_id order by votes desc) as place
--   from public.awards_tally t
-- ) x
-- where place = 1
-- order by nomination_sort, votes desc;

-- Проверка, что один аккаунт не голосовал дважды в одной номинации:
-- select user_id, nomination_id, count(*)
-- from public.awards_votes
-- group by user_id, nomination_id
-- having count(*) > 1;

-- Общая статистика:
-- select count(*) as total_votes, count(distinct user_id) as voters from public.awards_votes;
