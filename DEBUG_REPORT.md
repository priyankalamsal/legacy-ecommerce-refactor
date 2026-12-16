# Debug Report: Legacy Order Service

This report covers how I stabilized the inherited order service. For each issue it gives the symptom, how I diagnosed it, the root cause and the fix I chose. Each fix is in its own commit, so `git log` shows the history phase by phase.

## Baseline

I first ran `npm test` against the code exactly as I received it (commit `Legacy baseline`). Then I sorted every failing test into one of five bug categories.

| Category | Failing tests (before) | After |
|---|---|---|
| Race Condition | 2: concurrent decrement, overselling | ✅ |
| Memory Leak | 1: resources retained across calls | ✅ |
| N+1 Query | 1: 100 orders in at most 3 queries | ✅ |
| Business Logic | 7: five `calculateDiscount` cases, unknown code, checkout total | ✅ |
| **Total** | **11 of 18 failing** | **18 of 18 passing, unmodified** |

The linter reported **41 problems** (37 errors, 4 warnings). It now reports **0**. I also added 50 new integration tests, so the full suite is 68 tests and all of them pass.

| Metric | Before | After |
|---|---|---|
| Stock after 50 concurrent checkouts of 1 unit (start 100) | **99** (49 updates lost) | **50** |
| Successful orders when 10 buyers compete for 3 units | **10** (7 oversold) | **3** (7 get `409`) |
| Queries for `GET /orders` with 100 orders | **101** | **1** |
| `GET /orders` test duration, 100 orders × 3 items (local, incl. setup) | ~47 ms | ~15 ms |
| Heap after 3,000 `processData` calls (after GC) | 5 MB → **385 MB** (+7,400%) | 3.6 MB → 3.6 MB (0%) |
| Heap after 10,000 `POST /process-data` requests | process heads toward OOM | 8.9 MB → 8.2 MB (−8%) |

## Race Condition

**Symptom.** Under concurrent checkouts the stock count drifted. When 50 requests each bought 1 unit from a stock of 100, the stock ended at 99 instead of 50. When 10 buyers competed for 3 units, all 10 orders succeeded.

**Diagnosis.** I reproduced it with `Promise.all` over 50 parallel `POST /orders` requests, as the FAQ suggests. The final stock of 99 means 49 of the 50 writes were lost, so nearly every request had read `stock = 100` before any of them wrote.

**Root cause.** `processOrder` ran a read-modify-write cycle with no lock and no transaction:

```js
const p = (await db.query('SELECT * FROM products WHERE id = $1', [id])).rows[0];
// ... another query here widened the window ...
await db.query('UPDATE products SET stock = $1 WHERE id = $2', [p.stock - qty, id]);
```

Every request computed the new stock from its own stale copy and overwrote the others' writes (a lost update). Because there was no transaction, a multi-item order that failed on its second line had already decremented the first one.

**Fix.** Stock is now reserved with one atomic conditional update, inside a transaction that also covers the order insert (`src/services/inventoryService.js`):

```sql
UPDATE products SET stock = stock - $1
WHERE id = $2 AND stock >= $1
RETURNING id, price
```

The `UPDATE` takes a row lock and re-checks the committed value of `stock`, so concurrent buyers of the same product are processed one at a time. If no row is updated, the request fails with `409` (out of stock) or `404` (unknown product), and the whole transaction rolls back. Two further safeguards:

- **Deterministic lock order.** Order lines are merged and sorted by `product_id` before locking. Two orders that hold the same products in opposite order can therefore never deadlock. A test sends 40 such orders at once.
- **Database constraint.** `CHECK (stock >= 0)` makes PostgreSQL reject a negative stock value even if a future code path skips the service.

**Why pessimistic locking.** I chose this over optimistic locking (a `version` column with retries). A checkout during a sale is exactly the high-contention case where optimistic retries keep colliding. A single conditional `UPDATE` holds the lock for only a few milliseconds and needs no retry loop.

## Memory Leak

**Symptom.** Memory grew without limit under sustained traffic to `POST /process-data`, and Node printed `MaxListenersExceededWarning`.

**Diagnosis.** That warning pointed to an `EventEmitter`. I called `processData` in a loop with `--expose-gc`, forced a GC after each batch, and recorded `heapUsed` and the listener count. After 3,000 calls there were **3,200 listeners, 5.1 million cached entries and 385 MB of heap**. Memory grew quadratically, not linearly.

**Root cause.** Each call registered a new listener on a module-level emitter and never removed it:

```js
bus.on('processed', (result) => { processedCache.push({ payload, result, at: Date.now() }); resolve(result); });
bus.emit('processed', result);
```

Every `emit` re-ran all earlier listeners, so call *n* pushed *n* entries into `processedCache`. The cache also kept each caller's full request payload, although a comment said it kept "the last 100 results". At 10,000 requests that comes to about 50 million retained objects, and the container is killed for running out of memory.

**Fix.** Nothing here needed to be asynchronous or event-driven, so `processData` is now a plain synchronous function. The audit cache is a bounded buffer that holds the last 100 summaries and drops the oldest. It no longer keeps request payloads.

**Verification.** `scripts/memory-load-test.js` sends 10,000 sequential requests against the running service. It forces a GC through `GET /metrics/memory?gc=true` (the Docker image runs with `--expose-gc`) and fails if the heap grows by more than 15%. Result: 8.9 MB → 8.2 MB.

## N+1 Query

**Symptom.** `GET /orders` got slower as orders accumulated.

**Diagnosis.** I counted queries with the counter in `src/db.js`. Listing 100 orders issued **101 queries**: one for the orders and one for each order's items.

**Root cause.** The controller loaded the items lazily inside a loop:

```js
for (const order of orders) {
  order.items = (await db.query('SELECT * FROM order_items WHERE order_id = $1', [order.id])).rows;
}
```

Each iteration also waited on a network round-trip, so latency grew linearly with the number of orders.

**Fix.** `orderRepository.findAllWithItems()` builds the whole response in **one query**: a `LEFT JOIN` grouped by order, with `json_agg` nesting the items. `FILTER (WHERE oi.id IS NOT NULL)` gives an order with no items an empty array instead of `[null]`. I also added an index on `order_items(order_id)`, because PostgreSQL does not index foreign keys automatically. Checkout now inserts all line items with a single `INSERT ... SELECT FROM UNNEST(...)` instead of one insert per line. Result: 101 queries → 1, and the test duration fell from about 47 ms to 15 ms locally.

## Business Logic

**Symptom.** Every order without a discount code was charged **0.00**. Percentage discounts produced negative totals, and unknown codes produced `NaN`.

**Diagnosis.** I fed the boundary inputs the brief lists (0%, 100%, negative totals) plus some common real-world values to `calculateDiscount` and compared the outputs with the legacy unit tests.

**Root cause.** There were five independent bugs in one six-line function, plus one in the code lookup:

1. `if (d == 0) return 0;` returned 0 instead of the original total, so customers without a code paid nothing.
2. `t * d / 10` divided by 10 instead of 100, so a 10% discount removed 100% and larger rates went negative.
3. A 100% discount therefore returned `80 - 800 = -720`.
4. Negative totals were accepted silently.
5. There was no rounding to cents, so `19.99 × 0.85` produced `16.9915`.
6. `getDiscountRate('BOGUS')` returned `undefined`, which made the total `NaN`.

**Fix.** The rewritten `calculateDiscount(totalAmount, discountRate)`:

- divides by 100;
- returns the original total for 0% and `0` for 100%;
- throws `RangeError` for negative totals or rates outside 0–100, and `TypeError` for non-numeric input;
- rounds to cents with an `EPSILON` correction, so that `1.005` becomes `1.01`.

Discount codes are case-insensitive and trimmed. Unknown codes return 0. The lookup uses `Object.hasOwn`, so a code such as `toString` can't resolve to an inherited property. `tests/integration/discount.edgecases.test.js` runs a table of more than 35 boundary inputs through the function directly and through checkout.

## Code Quality

**Symptom.** The checkout logic lived in a single function of about 60 lines, `processOrder(req, res)`. It mixed HTTP parsing, validation, SQL, pricing and response writing, used variables named `b`, `t`, `d`, `x` and `p`, and failed linting with 41 problems.

**Diagnosis.** I ran ESLint with `max-lines-per-function: 50`, `eqeqeq`, `no-var` and `no-console`, and traced which concerns each block of `processOrder` handled.

**Root cause.** The service had grown by accretion without any layering. Because business logic depended on `req` and `res`, it couldn't be tested or reused without HTTP. Errors went to `console.log` and returned a generic 500. Database credentials were hardcoded both in `db.js` and in `docker-compose.yml`.

**Fix.**

- **Layering.** Controllers only translate HTTP. `orderService.placeOrder({ customerEmail, items, discountCode })` holds the business flow; it is 10 lines long and knows nothing about Express. `inventoryService` owns stock reservation, and `orderRepository` owns SQL. The longest function in `src/` is now well under the 50-line limit.
- **Naming.** `t` is now `subtotal`, `d` is `discountRate`, `x` is `discountAmount`, and the discount codes live in a frozen, named constant.
- **Errors.** Typed `ValidationError` (400), `NotFoundError` (404) and `OutOfStockError` (409) are handled by one central error middleware. Validation errors list every problem in a `details` array.
- **Config and ops.** Credentials now come from `.env`, with `.env.example` committed and `.env` git-ignored. Both services have health checks, and the app waits for `db` with `condition: service_healthy`. The image is `node:20-alpine`, runs as a non-root user and installs production dependencies only. Startup failures exit non-zero instead of leaving an unhandled rejection, and `SIGTERM` triggers a graceful shutdown.
- **Lint.** `npm run lint` (ESLint with `--max-warnings 0`) reports 0 errors and 0 warnings.
