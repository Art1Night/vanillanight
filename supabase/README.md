# Премия VanillaNight · настройка

Страница: `https://art1night.fun/awards.html`
База: Supabase `memeennruxbrbmajlaqg`.

## 1. SQL

Supabase → **SQL Editor** → New query → вставь содержимое `awards.sql` → **Run**.

Затем один раз выполни `awards-suggestions.sql` — он создаёт таблицу заявок на свои номинации.

Создадутся:

- `awards_settings` — открыто/закрыто голосование и видимость итогов;
- `awards_nominations` — номинации;
- `awards_candidates` — кандидаты;
- `awards_votes` — голоса;
- RLS-политики: один пользователь — один голос в номинации;
- функция `awards_results` — итоги, только когда `results_visible = true`.

## 2. Discord OAuth

1. Открой [discord.com/developers/applications](https://discord.com/developers/applications) → **New Application**.
2. Название: `VanillaNight Awards`.
3. **OAuth2 → Redirects** → добавь:

```
https://memeenrruxbrbmajaqg.supabase.co/auth/v1/callback
```

4. Скопируй **Client ID** и **Client Secret**.

## 3. Supabase Auth

Supabase → **Authentication → Providers → Discord**:

- включи провайдер;
- вставь Client ID и Client Secret;
- сохрани.

Затем **Authentication → URL Configuration**:

- **Site URL**: `https://art1night.fun`
- **Redirect URLs**:
  - `https://art1night.fun/awards.html`
  - `https://www.art1night.fun/awards.html`

## 4. Кандидаты

Supabase → **Table Editor → awards_candidates** → **Insert row**.

Нужны:

- `nomination_id` — id номинации из `awards_nominations`;
- `name` — ник;
- `note` — короткое описание;
- `avatar_url` — ссылка на аватар, необязательно;
- `sort` — порядок.

Пример SQL:

```sql
insert into public.awards_candidates (nomination_id, name, note, sort)
select id, 'Nick', 'Лучший модератор сезона', 1
from public.awards_nominations
where slug = 'moderator';
```

## 5. Открыть и закрыть голосование

Открыто:

```sql
update public.awards_settings
set voting_open = true, results_visible = false
where id = 1;
```

Закрыто, итоги видны:

```sql
update public.awards_settings
set voting_open = false, results_visible = true
where id = 1;
```

Закрыто, итоги скрыты:

```sql
update public.awards_settings
set voting_open = false, results_visible = false
where id = 1;
```

## 6. Заявки на свои номинации

Форма на странице пишет в таблицу `awards_suggestions`. Смотреть:

**Supabase → Table Editor → awards_suggestions**

Там будут:

- `author` — Discord-имя;
- `title` — название номинации;
- `description` — описание;
- `status` — по умолчанию `new`;
- `created_at`.

## 7. Где смотреть голоса

Сырые голоса: **Table Editor → awards_votes**. Там только id, без имён.

Для удобства выполни один раз `awards-tally.sql` — появится представление `awards_tally` с номинациями, кандидатами и количеством голосов.

Все результаты:

```sql
select *
from public.awards_tally
order by nomination_sort, votes desc, candidate;
```

Победители:

```sql
select nomination, candidate, votes
from (
  select t.*, rank() over (partition by nomination_id order by votes desc) as place
  from public.awards_tally t
) x
where place = 1
order by nomination_sort, votes desc;
```

Проверка на двойной голос:

```sql
select user_id, nomination_id, count(*)
from public.awards_votes
group by user_id, nomination_id
having count(*) > 1;
```

Общая статистика:

```sql
select count(*) as total_votes, count(distinct user_id) as voters
from public.awards_votes;
```

## 8. Проверка

1. Открой `/awards.html`.
2. Нажми «Войти через Discord».
3. Разреши доступ.
4. Вернись на страницу, проголосуй.
5. Проверь в Table Editor, что появилась строка в `awards_votes`.
6. Попробуй проголосовать второй раз — голос должен обновиться, а не добавиться.

## 9. Важно

- В сайте используется только `sb_publishable_...` — это публичный ключ.
- `sb_secret_...` в сайт не вставлять. Старый секрет, который был в чате, перевыпусти: **Project Settings → API → Secret keys**.
- Бесплатный Supabase может засыпать после простоя. Перед голосованием открой dashboard.
- Если кандидатов нет, страница покажет «Кандидаты пока не добавлены».
