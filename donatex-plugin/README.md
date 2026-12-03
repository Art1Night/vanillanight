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
referral:
  enabled: true
  bonus-days: 3
  default-percent: 10.0
  block-self-referral: true
notify:
  enabled: true
  in-dry-run: false
  sound: "ENTITY_PLAYER_LEVELUP"
  lines:
    - "<#3dffa0>✿</#3dffa0> <#00d4d4>ᴅᴀᴛᴀ</#00d4d4> <#ffffff>%date%</#ffffff> <#00d4d4>ʙᴘеᴍя</#00d4d4> <#ffffff>%time%</#ffffff> <#3dffa0>✿</#3dffa0>"
    - "<#3dffa0>✿</#3dffa0> <#00d4d4>ᴛᴘs</#00d4d4> <#ffffff>%tps%</#ffffff> <#00d4d4>ᴏʜлᴀйʜ</#00d4d4> <#ffffff>%online%</#ffffff> <#3dffa0>✿</#3dffa0>"
    - "<gradient:#00d4d4:#3dffa0>✿ ❖ ─────────── ❖ ✿</gradient>"
    - "<#3dffa0>✿</#3dffa0> <#00d4d4>%service%</#00d4d4> <#ffffff>%nick%</#ffffff> <#00d4d4>·</#00d4d4> <#ffffff>%duration%</#ffffff> <#3dffa0>✿</#3dffa0>"
    - "<gradient:#00d4d4:#3dffa0>✿ ❖ ─────────── ❖ ✿</gradient>"
```

- `notify.lines` — сообщения в чат и консоль в формате MiniMessage.
- `%nick%`, `%days%`, `%duration%`, `%amount%`, `%service%`, `%username%`, `%date%`, `%time%`, `%tps%`, `%online%` — подстановки.
- `notify.in-dry-run: true` — показать уведомление даже в dry-run.
- `notify.sound` — звук игрокам, можно оставить пустым.

- `sponsor-days` — сколько дней за 250 ₽.
- `%nick%` и `%days%` подставляются в команду.
- `discord-webhook` — необязательные уведомления.

## Команды

- `/vndonate reload` — перечитать конфиг.
- `/vndonate status` — состояние, последний донат, dry-run.

Право: `vndonate.admin` (по умолчанию op).

## Рефералка стримеров

1. Админ создаёт код:

```
/ref create VOVA vova_11643 10
```

2. Зритель пишет в сообщении доната:

```
sponsor Nick ref:VOVA
```

3. Плагин:

- даёт покупателю +3 дня к спонсорке (только за первую покупку);
- считает стримеру 10% от суммы в `referrals.json`;
- пишет использование кода.

Команды:

- `/ref` — свой код и заработок.
- `/ref stats [код]` — статистика.
- `/ref top` — топ по заработку.
- `/ref create <код> <владелец> [процент]` — создать код.
- `/ref remove <код>` — удалить.
- `/ref percent <код> <процент>` — изменить процент.
- `/ref payout <код> <сумма>` — отметить выплату.
- `/ref list` — все коды.

Скидку через DonateX сделать нельзя — вместо неё бонусные дни покупателю и процент стримеру.

Самореферал блокируется, если DonateX-ник совпадает с владельцем кода.

## Важно

- Нужен LuckPerms для команды спонсорки (или поменяй `sponsor-command`).
- Токен DonateX — секрет, не публикуй `config.yml`.
- Плагин сам создаёт `plugins/VanillaNightDonate/state.json` — не удаляй, иначе старые донаты могут выдаться повторно.
- Проверено на Purpur 1.21.11 (Paper API 1.21.11).
