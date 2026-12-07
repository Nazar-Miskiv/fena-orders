# Fena Orders

Browse products, place an order for an existing customer, and run the order through payment, expiry, or a full refund. The browser shows the order and payment states separately. A background worker closes unpaid orders and delivers simulated confirmations.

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

| Try this                                                                               | What to check                                                                                                                                                               |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add one Oak Chair, check out as `gb@example.test`, and use `SAVE10`.                   | The details page shows a £100 subtotal, £10 discount, £18 VAT, and a £108 total.                                                                                            |
| Simulate a failed payment, then a successful one.                                      | The failed attempt leaves the order pending. The successful attempt shows paid immediately. The worker logs a simulated failure and retries the confirmation independently. |
| Issue a full refund and reopen the details from order history.                         | The order and payment state show refunded, with the £108 refund amount and timestamp.                                                                                       |
| Check out as `ie@example.test` with the same chair and coupon, then close the browser. | The total is €121.77. With the worker running, the unpaid order expires after ten minutes. Reopen the details to see the updated state.                                     |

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

**Checkout fixes the price and deadline.** The existing customer's email selects the delivery country and currency. The API applies one eligible customer coupon before country VAT, rounds per line in minor units, and stores the resulting amounts. A category coupon applies only to matching lines. Missing currency prices are rejected. Inventory is checked at checkout and again when paying. Unpaid orders hold no reservation.

**Payment and expiry coordinate through database locks.** Payment compares the database clock with the saved deadline. The worker selects up to 100 due pending orders per sweep using a partial index and `FOR UPDATE SKIP LOCKED`. It commits status changes and abandoned counters together. A restarted worker picks up remaining orders by their saved deadlines. A delayed sweep can leave a pending label visible briefly, while the API rejects late payment immediately.

**Confirmation is separate from the payment response.** Successful payment, stock deduction, the completed counter, and creation of the pg-boss job commit together. Delivery failures leave payment intact. The worker retries and preserves exhausted jobs for manual recovery. [Order worker operations](docs/order-worker.md)

**Refund is an idempotent full reversal in the demo.** Repeating the request returns the same refund amount and timestamp. The completed count records the historical payment. Inventory is not automatically replenished.

## Verification

Run the unit tests and build from the repository root.

```sh
npm test
npm run format:check
npm run build
```

Create a dedicated integration database once, then run the integration suite.

```sh
docker compose exec -T postgres createdb -U fena fena_orders_local_test
TEST_DATABASE_URL=postgres://fena:fena@127.0.0.1:55434/fena_orders_local_test npm run test:integration
```

The test database name must end in `_test`. The suite applies migrations and uses isolated fixture IDs and queue schemas.

| Test layer                                                  | Evidence                                                                                                                                                                                                  |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Pricing](api/tests/pricing.test.ts)                        | Minor-unit rounding, category discounts, missing prices, stock policies, and duplicate lines                                                                                                              |
| [HTTP and PostgreSQL](api/tests/orders.integration.test.ts) | Ten-minute deadline persistence, bounded sweeps around locked rows, late payment conflicts, single counter increments, rollback, confirmation retry and dead-letter recovery, and idempotent full refunds |

### Manual acceptance

Run the demo walkthrough on desktop and mobile. Check history and reload a direct order URL. For the full expiry check, leave an unpaid order for ten minutes with its browser tab closed and the worker running. Integration tests verify deadline persistence and exercise expiry with shortened test deadlines.

## Known limitations

The demo uses a shared order list and simulated providers. Customer registration, sign-in, customer and catalog administration, and partial refunds are outside its scope. Confirmation recovery is manual and time-limited. See the [worker operations guide](docs/order-worker.md) for the replay command and rollout sequence.

## Production readiness

Before deploying, add order-level authorization, provider idempotency and authenticated webhooks, secret management, tested database backups and migrations, and alerts for the oldest pending order, queue lag, retries, dead letters, and database saturation. Roll out the expiry index before starting the worker. Size the connection pools for both API and worker traffic.

## AI-assisted development

The implementation reuses existing order-processing code. The storefront and batch expiry are recorded in separate commits.

Codex helped inspect the HTTP and transaction contracts, implement changes, and run checks. Examples from the working conversation are summarized below.

- **Identify reusable components and their dependencies.** Traced checkout, payment, and worker calls before choosing the client and expiry changes.
- **Check every PDF requirement.** Mapped functional requirements to API and browser scenarios, then validated the required documentation and artifacts.
- **Explore batch expiry using the stored deadline.** Worked through how PostgreSQL row locks coordinate payment and concurrent workers, then verified that a late payment is rejected and the abandoned counter changes once.
