-- Кандидаты премии VanillaNight · сезон 4
-- Выполнять после awards.sql. Повторный запуск не создаёт дубликаты.

insert into public.awards_candidates (nomination_id, name, avatar_url, sort, active)
select n.id,
       v.name,
       'https://mc-heads.net/avatar/' || v.name || '/128',
       v.sort,
       true
from (values
  ('moderator', 'WhiteSoulRR', 1),
  ('moderator', 'kekmorii', 2),
  ('moderator', 'sasandra', 3),

  ('media', 'L0ki01Player', 1),
  ('media', 'WhiteSoulRR', 2),
  ('media', 'BigSnake13400', 3),
  ('media', 'xalvamalva', 4),

  ('player', 'Ch1nazes26', 1),
  ('player', 'dinozavrikrikkk', 2),
  ('player', 'Lanzri', 3),
  ('player', 'kekmorii', 4),
  ('player', 'kyte02', 5),
  ('player', 'WhiteSoulRR', 6),
  ('player', 'darknyasha3', 7),
  ('player', 'vova_11643', 8),
  ('player', 'smetanka0021', 9),
  ('player', 'Kelajna', 10),
  ('player', 'sasandra', 11),
  ('player', 'mrcrabicks', 12),
  ('player', 'top_endera_girl', 13),
  ('player', '_Malutka_', 14),
  ('player', 'Sharpness', 15),

  ('lady', 'sasandra', 1),
  ('lady', 'Kelajna', 2),
  ('lady', 'top_endera_girl', 3),
  ('lady', 'Waferr_', 4),
  ('lady', 'nonomber', 5),
  ('lady', '_CoJlblIIIKo_', 6),

  ('cheboksar', 'BigSnake13400', 1),
  ('cheboksar', 'goj12bb', 2),
  ('cheboksar', 'Mish_8909', 3),
  ('cheboksar', 'harter_001', 4),

  ('nextgen', 'BigSnake13400', 1),
  ('nextgen', '3_BOBER_3', 2),
  ('nextgen', 'L0ki01Player', 3),
  ('nextgen', '3ifir', 4),
  ('nextgen', 'CHUMACHECHKA', 5),
  ('nextgen', 'sasandra', 6),
  ('nextgen', 'darknyasha3', 7),
  ('nextgen', 'WespB', 8),

  ('oldgen', 'Lanzri', 1),
  ('oldgen', 'Sharpness', 2),
  ('oldgen', '_Malutka_', 3),
  ('oldgen', 'goj12bb', 4),
  ('oldgen', 'vova_11643', 5),
  ('oldgen', 'top_endera_girl', 6),
  ('oldgen', 'sigma027t', 7)
) as v(slug, name, sort)
join public.awards_nominations n on n.slug = v.slug
where not exists (
  select 1 from public.awards_candidates c
  where c.nomination_id = n.id and c.name = v.name
);
