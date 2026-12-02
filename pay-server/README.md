# VanillaNight · приём платежей ЮKassa

Бэкенд для оплаты на сайте без редиректа: создаёт платёж через API ЮKassa,
возвращает QR для СБП, принимает вебхук и автоматически выдаёт услугу через RCON.

## 1. Тестовый магазин

1. Откройте кабинет ЮKassa и создайте **тестовый магазин**:
   https://yookassa.ru/docs/support/merchant/payments/implement/test-store
2. Возьмите из него **shopId** и **секретный ключ**.
3. Пока тестируете — используйте тестовые способы оплаты из инструкции.

## 2. Запуск

Нужен Node.js 20+.

```bash
cd pay-server
cp .env.example .env
nano .env
npm install
npm start
```

В `.env` заполните:

- `YOOKASSA_SHOP_ID`, `YOOKASSA_SECRET_KEY` — из тестового магазина;
- `ALLOWED_ORIGIN` — домен сайта;
- `RCON_HOST`, `RCON_PORT`, `RCON_PASSWORD` — чтобы выдавать услуги автоматически;
- `DRY_RUN=1` — если RCON пока не настроен, команды только пишутся в лог.

Проверка: `curl http://127.0.0.1:8787/health`.

## 3. Домен и HTTPS

Нужен поддомен, например `pay.art1night.fun`:

```nginx
server {
    listen 80;
    server_name pay.art1night.fun;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Затем `certbot --nginx -d pay.art1night.fun`.

В `donate.html` замените `PAY_API` на `https://pay.art1night.fun`.

## 4. Вебхук

В кабинете ЮKassa укажите URL уведомлений:

```
https://pay.art1night.fun/api/yookassa/webhook
```

Событие: `payment.succeeded`.

Вебхук не доверяет телу запроса: сервер сам запрашивает платёж по `id`
и проверяет статус через API.

## 5. Автовыдача

В `.env`:

```
RCON_HOST=127.0.0.1
RCON_PORT=25575
RCON_PASSWORD=...
DRY_RUN=0
```

Команды:

- спонсорка: `lp user %nick% parent addtemp sponsor 30d`
- разбан: `pardon %nick%`

Проверьте, что RCON включён в `server.properties` и доступен only с localhost.

## 6. Тест без ЮKassa

Для проверки интерфейса:

```
MOCK=1 npm start
```

Сервер вернёт фейковый QR, а через 12 секунд отметит платёж оплаченным.
На сайте появится «Оплачено».

## 7. Что дальше

- Партнёрские коды: добавить таблицу кодов и поле `code` в заказ.
- Кабинет стримера: отдельная страница со статистикой.
- Чек НПД: настроить выдачу через «Мой налог» или сервис-партнёр.
