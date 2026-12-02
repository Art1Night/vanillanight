# VanillaNight · DonateX-бот

Бот читает донаты через API DonateX и автоматически выдаёт услуги на сервере.

## Как работает

1. Раз в 15 секунд бот запрашивает последние донаты.
2. Новые донаты разбирает по сообщению:
   - `sponsor Nick` → спонсорка на 30 дней;
   - `unban Nick` → снятие блокировки;
   - если услуги в сообщении нет: 250+ ₽ → спонсорка, 400+ ₽ → разбан.
3. Выдаёт через RCON.
4. Пишет лог и, если указан вебхук, уведомляет Discord.

Существующие донаты при первом запуске пропускаются — бот ставит точку отсчёта.

## Настройка

```bash
cp .env.example .env
nano .env
npm install
npm start
```

`.env`:

```
DONATEX_TOKEN=токен из настроек стримера DonateX
DRY_RUN=1
POLL_INTERVAL=15000
ALLOW_TEST=0
RCON_HOST=127.0.0.1
RCON_PORT=25575
RCON_PASSWORD=...
DISCORD_WEBHOOK=
```

- `DRY_RUN=1` — команды только пишутся в лог, ничего не выдаётся.
- `ALLOW_TEST=1` — обрабатывать тестовые донаты.
- `DISCORD_WEBHOOK` — необязательный вебхук для уведомлений.

## Проверка

```bash
DRY_RUN=1 npm start
```

Сделай тестовый донат с сообщением `sponsor TestNick` — в логе появится:

```
[dry-run] lp user TestNick parent addtemp sponsor 30d
```

Потом поставь `DRY_RUN=0` и настрой RCON.

## Где держать

Бот должен работать 24/7. Подойдёт VPS, тестовый сервер или домашний ПК (пока включён).

Systemd:

```ini
[Unit]
Description=VanillaNight DonateX Bot
After=network.target

[Service]
WorkingDirectory=/opt/vanillanight-donatex
ExecStart=/usr/bin/node bot.cjs
Restart=always
EnvironmentFile=/opt/vanillanight-donatex/.env

[Install]
WantedBy=multi-user.target
```

## Важно

- Токен DonateX — секрет. Не публикуй `.env` и не коммить его.
- Бот не создаёт платежи: оплата проходит на странице DonateX.
- Если донат без ника — бот не выдаёт и пишет предупреждение в Discord.
