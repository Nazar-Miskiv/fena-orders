# Fena Orders

Browse products, place an order for an existing customer, and run the order through payment, expiry, or a full refund. The browser shows the order status and the latest payment attempt. A background worker closes unpaid orders and delivers simulated confirmations.

[Source on GitHub](https://github.com/Nazar-Miskiv/fena-orders) · [How to run the demo](#run-the-demo) · [Architecture](#how-an-order-moves-through-the-system) · [Verification](#verification)

## Run the demo

You need Node.js 22.12 or later, npm, and Docker with Compose. Run these commands from the repository root.

```sh
npm ci
docker compose up -d --wait
test -f .env || cp .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```

Wait for `API listening on http://127.0.0.1:3001` and `Order worker ready` in the terminal. Vite can display its URL before the API starts. Open the [storefront](http://127.0.0.1:5174). Vite forwards API requests to port 3001. The worker runs as a separate process, and PostgreSQL listens on local port 55434. The seed and Compose credentials are for local use.

| Try this                                                                               | What to check                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add one Oak Chair, check out as `gb@example.test`, and enter `SAVE10`.                 | Before creating the order, checkout shows a £100 subtotal, £10 discount, £18 VAT, and £108 total.                                                                                                                       |
| Simulate a failed payment and reload the details. Then simulate a successful payment.  | The order stays pending after the failure and shows the declined attempt and its time after reload. After payment succeeds, the order shows paid and the confirmation email status updates when the worker delivers it. |
| Issue a full refund and reopen the details from order history.                         | Search using the same customer email. The order shows refunded with the £108 amount and timestamp.                                                                                                                      |
| Check out as `ie@example.test` with the same chair and coupon, then close the browser. | The total is €121.77. The worker expires the unpaid order after ten minutes and makes the reserved chair available again.                                                                                               |

The seed also includes the furniture-only coupon `FURN20`, expired coupon `OLD10`, and products with a missing currency price or no stock.

To serve the production build locally, stop the development command, then run `npm run build` and `npm run serve`. Open [port 3001](http://127.0.0.1:3001). Express serves the assets, client routes, and API while the worker runs separately. Stop PostgreSQL with `docker compose down`; its named volume preserves the local data.

## How an order moves through the system

```mermaid
flowchart TB
    Browser[React storefront] -->|HTTPS| Ingress[TLS ingress]
    Ingress -->|Static assets| Frontend[Web host]
    Ingress -->|Order requests| API[Express API replicas]
    subgraph PG[Managed PostgreSQL]
        DB[(Orders, inventory and counters)]
        Queue[pg-boss confirmation queue]
        DLQ[Confirmation dead-letter queue]
        Queue -->|Exhausted retries| DLQ
    end
    API -->|Read and write order data| DB
    API -->|Confirmation job in payment transaction| Queue
    Sweep[Expiry loop in worker replicas] -->|Claim and expire due orders| DB
    Delivery[Confirmation handler in worker replicas] -->|Consume and retry| Queue
    Delivery -->|Record delivery| DB
    API -.-> Payments[Payment provider]
    Delivery -.-> Email[Email provider]
```

- **Implemented locally.** React Router owns navigation; Express and Zod handle the HTTP contract; Drizzle persists orders and migrations in PostgreSQL. The worker runs an expiry loop and a pg-boss confirmation handler.
- **Simulated locally.** Payment and refund actions update local state. Email delivery writes a confirmation record with the recipient and order details.
- **Needed in production.** The topology adds HTTPS ingress, static hosting, access control, managed PostgreSQL, provider adapters, and operational monitoring. API and worker replicas can scale separately.

### Technical decisions and assumptions

PostgreSQL keeps order updates, inventory, customer counters and confirmation enqueueing within one database transaction. Drizzle supplies typed queries and versioned migrations. pg-boss uses the same database for durable retries and dead-letter recovery.

**Quotes and reusable coupons.** `POST /api/orders/quote` accepts the checkout payload and returns the subtotal, discount, VAT, total and line amounts without creating an order. The existing customer's email selects the delivery country and currency. An eligible customer-owned coupon can be reused on later orders. Each order accepts one coupon, applied before VAT and only to eligible categories. Quotes and checkout share the pricing calculation, which rounds per line in minor units.

**Inventory reservation and expiry.** Checkout locks products in ID order, rechecks prices and availability, deducts the reserved quantity from available stock, and creates the order in the same transaction. A failed payment keeps the reservation until the original ten-minute deadline. Payment consumes the reservation, and expiry returns the reserved quantity and increments the abandoned count. Products explicitly marked for backorder can have negative availability. Pre-migration open orders have no reservation, so they still check and deduct available stock at payment. If that stock is unavailable, payment returns a conflict with the affected product and the open order will expire at its existing deadline.

**Payments and confirmation.** The database clock governs the payment deadline. The worker claims up to 100 open orders per sweep with `FOR UPDATE SKIP LOCKED`. The order has one lifecycle status and each accepted payment attempt has its own outcome and timestamp. Successful payment, the completed count and the confirmation job commit together. The details page displays the last payment attempt and the simulated email delivery status. Set `SIMULATE_EMAIL_FAILURE_RATE` between `0` and `1` to simulate a transient failure on the initial delivery attempt. The default is `0`. [Order worker operations](docs/order-worker.md)

**Full refunds and counters.** A repeated full refund returns the original refund amount and timestamp. The completed count measures historical successful payments and includes refunded orders. A financial refund leaves available stock unchanged because there is no returns intake in the demo. Stock would be replenished after a returned item was received and approved for resale.

**Request retries and order history.** Send an `Idempotency-Key` with order creation and payment attempts. Retrying the same request with that key replays the saved response, including a declined payment. Reusing a key with different request data returns `409`. Use a new key for a new payment attempt. The browser supplies keys automatically. `GET /api/orders?email=gb%40example.test&limit=20` returns `orders` and `nextCursor`. Pass that cursor with the same email to request the next page. The default limit is 20 and the maximum is 100. Email lookup is a demo history filter. Production requires sign-in and order-level access control.

**Server configuration.** Set `HOST=0.0.0.0` when running the API in a container. The default bind address is `127.0.0.1` and the default `PORT` is `3001`.

## Verification

With Docker running, one command starts isolated PostgreSQL, applies migrations, and runs pricing, API integration, and React tests.

```sh
npm test
npm run format:check
npm run build
```

The runner uses a temporary PostgreSQL container on a dynamically assigned local port and stops it after the suite. Use `npm run test:integration` to run only the API integration suite. You can supply `TEST_DATABASE_URL` to use a dedicated database whose name ends in `_test`.

| Test layer                                                  | Coverage                                                                                                                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Pricing](api/tests/pricing.test.ts)                        | Rounding, category discounts, missing prices, stock policies and duplicate lines                                                                                                                       |
| [HTTP and PostgreSQL](api/tests/orders.integration.test.ts) | Quote totals, customer and coupon validation, inventory reservation and release, expiry races, persistent attempts, request replay, paginated history, confirmation delivery and recovery, and refunds |
| [React](web/src/pages/orders.test.tsx)                      | Checkout totals before creation, coupon recalculation, and persisted payment and confirmation information on order details                                                                             |

### Manual acceptance

Run the demo walkthrough on desktop and mobile. Check history and reload a direct order URL. For the full expiry check, leave an unpaid order for ten minutes with its browser tab closed and the worker running. Integration tests verify deadline persistence and exercise expiry with shortened test deadlines.

## Known limitations

The demo uses email-filtered history and simulated providers. Customer registration, sign-in, customer and catalog administration, and partial refunds are outside its scope. Confirmation recovery is manual and time-limited. See the [worker operations guide](docs/order-worker.md) for the replay command and rollout sequence.

## Production readiness

Before deploying, add order-level authorization, provider idempotency and authenticated webhooks, secret management, tested database backups and migrations, and alerts for the oldest pending order, queue lag, retries, dead letters, and database saturation. Apply the database migration with the previous API and worker stopped, then start the updated services. Size the connection pools for both API and worker traffic.

## AI-assisted development

The assessment builds on the previous Fena implementation's [minor-unit pricing](api/src/orders/domain/pricing.ts), [order HTTP routes](api/src/orders/http/routes.ts), and [full-refund flow](api/src/orders/application/refund.ts). The review changes extend these modules with shared quote pricing, payment attempt history, and paginated order history.

Codex helped review the implementation, make the changes, and verify them. Below are verbatim Ukrainian excerpts from the feedback supplied as prompts in the follow-up Codex conversation.

- “Невдалі спроби оплати ніде не зберігаються.” This led to persisting each accepted attempt and showing the latest result after a reload.
- “Додайте preview-ендпоінт для розрахунку суми (POST /orders/quote) і показуйте підсумок на checkout.” This led to sharing checkout pricing with the preview endpoint and recalculating after coupon changes.
- “Для integration-тестів треба вручну створити БД, тому зробіть одну команду, яка все підніме, або налаштуйте globalSetup.” This led to the disposable PostgreSQL setup in the test runner.
