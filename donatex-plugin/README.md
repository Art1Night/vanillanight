# VanillaNightDonate

Плагин для Purpur/Paper 1.21.11: читает донаты DonateX и автоматически выдаёт услуги прямо на сервере. Без RCON, Node.js и отдельного хоста.

## Установка

1. Положи `VanillaNightDonate-1.0.0.jar` в папку `plugins/`.
2. Перезапусти сервер.
3. Открой `plugins/VanillaNightDonate/config.yml`.
4. Вставь токен DonateX в `donatex-token`.
5. Выполни `/vndonate reload`.
6. Проверь консоль.

Для работы нужен **Java 21** — как и сам Purpur 1.21.11.

## Первый запуск

По умолчанию `dry-run: true` — плагин только пишет команды в лог, ничего не выдаёт.

Сделай тестовый донат с сообщением:

```
sponsor TestNick
```

В консоли должно появиться:

```
[dry-run] lp user TestNick parent addtemp sponsor 30d
```

Если появилось — поставь `dry-run: false` и выполни `/vndonate reload`.

## Формат сообщения

- `sponsor Nick` — спонсорка на 30 дней.
- `unban Nick` — снять блокировку.
- Если услуга не указана: 250+ ₽ — спонсорка, 400+ ₽ — разбан.
- Ник можно указать как `ник: Nick`.

Без ника в сообщении плагин не выдаёт и пишет предупреждение.

## Настройки

```yaml
donatex-token: ""
poll-seconds: 15
dry-run: true
allow-test: false
sponsor-days: 30
min-sponsor: 250
min-unban: 400
sponsor-command: "lp user %nick% parent addtemp sponsor %days%d"
unban-command: "pardon %nick%"
discord-webhook: ""
```

- `sponsor-days` — сколько дней за 250 ₽.
- `%nick%` и `%days%` подставляются в команду.
- `discord-webhook` — необязательные уведомления.

## Команды

- `/vndonate reload` — перечитать конфиг.
- `/vndonate status` — состояние, последний донат, dry-run.

Право: `vndonate.admin` (по умолчанию op).

## Важно

- Нужен LuckPerms для команды спонсорки (или поменяй `sponsor-command`).
- Токен DonateX — секрет, не публикуй `config.yml`.
- Плагин сам создаёт `plugins/VanillaNightDonate/state.json` — не удаляй, иначе старые донаты могут выдаться повторно.
- Проверено на Purpur 1.21.11 (Paper API 1.21.11).
