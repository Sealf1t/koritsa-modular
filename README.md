# Корица — модульный сайт кофейни

Node.js 20+, Express, EJS и PostgreSQL. Включает каталог, корзину, аккаунты, историю заказов и платёжный адаптер.

## Быстрый запуск

1. Установите Node.js 20+ и Docker.
2. Скопируйте `.env.example` в `.env`.
3. Укажите `SESSION_SECRET` длиной не менее 32 символов.
4. Запустите PostgreSQL:

   ```bash
   docker compose up -d db
   ```

5. Установите зависимости и примените схему:

   ```bash
   npm install
   npm run db:migrate
   npm run dev
   ```

6. Откройте http://localhost:3000.

## Платежи

По умолчанию `PAYMENT_PROVIDER=mock`. Это локальный тестовый режим: он не списывает деньги и позволяет проверить оформление заказа и смену статуса на `paid`.

Для подключения эквайера установите `PAYMENT_PROVIDER=custom_http` и заполните:

- `PAYMENT_API_URL` — базовый HTTPS URL API провайдера;
- `PAYMENT_API_TOKEN` — секретный API-токен;
- `PAYMENT_WEBHOOK_SECRET` — секрет проверки webhook;
- `PAYMENT_CREATE_PATH` — путь создания платежа, по умолчанию `/payments`;
- `APP_URL` — публичный HTTPS адрес сайта.

### Контракт универсального адаптера

Сервер отправляет `POST {PAYMENT_API_URL}{PAYMENT_CREATE_PATH}` с Bearer-токеном и JSON:

```json
{
  "merchant_order_id": "UUID заказа",
  "amount": "12.34",
  "currency": "RUB",
  "description": "Заказ кофейни",
  "return_url": "https://site.example/payments/return?order_id=...",
  "metadata": { "payment_id": "...", "order_id": "..." }
}
```

Ожидает JSON-ответ:

```json
{ "id": "provider-payment-id", "confirmation_url": "https://provider.example/pay/..." }
```

Провайдер должен отправлять webhook на `POST /payments/webhook` с заголовком `X-Payment-Signature`, содержащим hex HMAC-SHA256 от исходного тела запроса, рассчитанный на `PAYMENT_WEBHOOK_SECRET`. Поддерживаемые события:

```json
{ "event": "payment.succeeded", "payment_id": "наш UUID платежа", "order_id": "UUID заказа" }
```

или

```json
{ "event": "payment.failed", "payment_id": "наш UUID платежа", "order_id": "UUID заказа" }
```

Если провайдер использует иной формат подписи, полей, API создания платежа или webhook, необходимо реализовать небольшой provider-specific адаптер по его официальной документации. Не включайте тестовый маршрут `mock` для production.

## Структура

- `src/modules/auth` — регистрация, вход, выход;
- `src/modules/menu` — меню;
- `src/modules/cart` — корзина;
- `src/modules/orders` — создание заказа и расчёт суммы;
- `src/modules/payments` — платёжный адаптер, создание платежа, webhook;
- `src/modules/dashboard` — профиль и история заказов;
- `src/modules/home`, `about`, `contacts` — публичные вкладки;
- `src/middleware` — CSRF и авторизация;
- `src/db/schema.sql` — схема PostgreSQL.

## Перед публикацией

- Подключите конкретного эквайера и протестируйте его sandbox.
- Уточните требования провайдера к webhook-подписи и идемпотентности.
- Настройте HTTPS, резервное копирование БД, мониторинг и ограничение доступа к секретам.
- Настройте фискализацию/кассовый чек и налоговые требования РФ, если они применимы к вашей модели продаж.
- Замените демонстрационные контакты кофейни.
- Проведите тестирование оплаты, повторных webhook и отказов провайдера.

**Важно:** это готовый модульный каркас и рабочий mock-flow, но не сертифицированная интеграция с конкретным эквайером. Реальный платёжный API требует документации выбранного провайдера.
