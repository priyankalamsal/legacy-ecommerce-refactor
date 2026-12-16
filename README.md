# Legacy E-Commerce Service: Refactor and Debug

This is an inherited Node.js + PostgreSQL order service. It started with a race condition that oversold stock, a quadratic memory leak, an N+1 query, broken discount maths and a monolithic checkout function. It is now stable, tested and lint-clean.

**What changed is in [`DEBUG_REPORT.md`](./DEBUG_REPORT.md)**, which covers the root cause and fix for each issue with before/after measurements. The git history has one commit per phase.

| | Before | After |
|---|---|---|
| Original test suite | 11 of 18 failing | 18 of 18 passing (unmodified) |
| Full suite including new integration tests | n/a | 68 of 68 passing |
| 50 concurrent checkouts (stock 100) | stock ends at 99 | stock ends at 50 |
| `GET /orders` with 100 orders | 101 queries | 1 query |
| Heap after 10k `POST /process-data` | grows quadratically toward OOM | flat (−8%) |
| ESLint | 41 problems | 0 |

## Stack

Node.js 20, Express, PostgreSQL 16 (`pg`), Docker Compose, Jest + Supertest, ESLint 9.

## Getting started

```bash
cp .env.example .env          # then change POSTGRES_PASSWORD (and DATABASE_URL to match)
docker compose up --build -d  # waits for both health checks to pass
docker compose ps             # app and db should show "healthy"
curl http://localhost:3000/health
```

On startup the app creates its schema and seeds three sample products.

## API

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness check that includes the database (200 / 503) |
| `POST` | `/orders` | Checkout: atomic stock reservation, discount, persisted in one transaction |
| `GET` | `/orders` | All orders with their items, in a single query |
| `POST` | `/process-data` | Summarise a batch of `{ qty, price }` records |
| `GET` | `/metrics/memory?gc=true` | Process memory, with an optional forced GC (for load tests) |

```bash
curl -X POST http://localhost:3000/orders -H 'Content-Type: application/json' \
  -d '{"customer_email":"me@example.com","items":[{"product_id":1,"quantity":2}],"discount_code":"SAVE10"}'
```

| Checkout outcome | Status |
|---|---|
| Created | `201` |
| Invalid email or items (`details` lists every problem) | `400` |
| Unknown product | `404` |
| Not enough stock (nothing is reserved) | `409` |

Discount codes are case-insensitive: `SAVE10`, `SAVE25`, `HALF`, `FREE`.

## Tests, lint and load test

The tests need a PostgreSQL database and **truncate every table**, so point them at a test database:

```bash
docker compose up -d db
# set DATABASE_URL (or TEST_DATABASE_URL) in .env, then:
npm install
npm test                 # 68 tests: unit + integration
npm run lint             # ESLint with --max-warnings 0

# Memory: 10,000 sequential requests against the running app, fails if the heap grows more than 15%
node scripts/memory-load-test.js http://localhost:3000 10000
```

```
src/
├── app.js                 # routes + central error handler
├── server.js              # http server, migrations, graceful shutdown
├── db.js                  # pg pool + query counter
├── errors.js              # ValidationError / NotFoundError / OutOfStockError
├── logger.js
├── controllers/           # HTTP only
├── services/              # orderService, inventoryService, discountCalculator, dataProcessor
└── models/                # schema.sql, migrations, orderRepository (SQL)
tests/
├── unit/                  # original suite (unchanged)
├── integration/           # orders.test.js (original) + checkout.concurrency + discount.edgecases (new)
└── helpers/
```
