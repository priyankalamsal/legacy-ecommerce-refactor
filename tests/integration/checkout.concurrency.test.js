// New tests written during the refactor (Phase 6): concurrent checkout
// behaviour, transactional rollback and lock ordering.
const request = require('supertest');
const app = require('../../src/app');
const { db, resetDatabase, createProduct, getStock } = require('../helpers/db');

beforeEach(resetDatabase);
afterAll(() => db.close());

function checkout(items, extra = {}) {
  return request(app)
    .post('/orders')
    .send({ customer_email: 'load@example.com', items, ...extra });
}

async function countRows(table) {
  const res = await db.query(`SELECT COUNT(*)::int AS n FROM ${table}`);
  return res.rows[0].n;
}

describe('concurrent checkout', () => {
  it('50 simultaneous single-unit checkouts leave exactly 50 of 100 in stock', async () => {
    const product = await createProduct({ stock: 100 });
    const results = await Promise.all(
      Array.from({ length: 50 }, () => checkout([{ product_id: product.id, quantity: 1 }]))
    );

    expect(results.map((r) => r.status)).toEqual(Array(50).fill(201));
    expect(await getStock(product.id)).toBe(50);
    expect(await countRows('orders')).toBe(50);
    expect(await countRows('order_items')).toBe(50);
  });

  it('150 buyers competing for 100 units: exactly 100 succeed, the rest get 409', async () => {
    const product = await createProduct({ stock: 100 });
    const results = await Promise.all(
      Array.from({ length: 150 }, () => checkout([{ product_id: product.id, quantity: 1 }]))
    );

    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(100);
    expect(statuses.filter((s) => s === 409)).toHaveLength(50);
    expect(await getStock(product.id)).toBe(0);
    expect(await countRows('orders')).toBe(100);
  });

  it('multi-item orders locking products in opposite order do not deadlock', async () => {
    const a = await createProduct({ name: 'A', stock: 100 });
    const b = await createProduct({ name: 'B', stock: 100 });
    const forward = [{ product_id: a.id, quantity: 1 }, { product_id: b.id, quantity: 1 }];
    const reverse = [...forward].reverse();

    const results = await Promise.all(
      Array.from({ length: 40 }, (_, i) => checkout(i % 2 ? forward : reverse))
    );

    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(await getStock(a.id)).toBe(60);
    expect(await getStock(b.id)).toBe(60);
  });
});

describe('transactional integrity', () => {
  it('rolls back earlier lines when a later line is out of stock', async () => {
    const plenty = await createProduct({ name: 'Plenty', stock: 10 });
    const scarce = await createProduct({ name: 'Scarce', stock: 1 });

    const res = await checkout([
      { product_id: plenty.id, quantity: 3 },
      { product_id: scarce.id, quantity: 2 },
    ]);

    expect(res.status).toBe(409);
    expect(res.body.details).toEqual({ product_id: scarce.id });
    expect(await getStock(plenty.id)).toBe(10);
    expect(await countRows('orders')).toBe(0);
  });

  it('merges duplicate lines for the same product', async () => {
    const product = await createProduct({ stock: 5, price: 10 });
    const res = await checkout([
      { product_id: product.id, quantity: 2 },
      { product_id: product.id, quantity: 3 },
    ]);

    expect(res.status).toBe(201);
    expect(res.body.items).toEqual([expect.objectContaining({ product_id: product.id, quantity: 5 })]);
    expect(res.body.total).toBe(50);
    expect(await getStock(product.id)).toBe(0);
  });

  it('the database refuses negative stock even if application checks are bypassed', async () => {
    const product = await createProduct({ stock: 1 });
    await expect(
      db.query('UPDATE products SET stock = stock - 5 WHERE id = $1', [product.id])
    ).rejects.toThrow(/products_stock_nonnegative/);
  });
});

describe('checkout input handling', () => {
  it.each([
    ['missing email', { items: [{ product_id: 1, quantity: 1 }] }],
    ['invalid email', { customer_email: 'nope', items: [{ product_id: 1, quantity: 1 }] }],
    ['empty items', { customer_email: 'a@b.co', items: [] }],
    ['zero quantity', { customer_email: 'a@b.co', items: [{ product_id: 1, quantity: 0 }] }],
    ['string quantity', { customer_email: 'a@b.co', items: [{ product_id: 1, quantity: '2' }] }],
  ])('returns 400 for %s', async (_label, body) => {
    const res = await request(app).post('/orders').send(body);
    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.details)).toBe(true);
  });

  it('returns 404 for an unknown product', async () => {
    const res = await checkout([{ product_id: 9999, quantity: 1 }]);
    expect(res.status).toBe(404);
  });

  it('applies a discount code at checkout', async () => {
    const product = await createProduct({ price: 25, stock: 10 });
    const res = await checkout([{ product_id: product.id, quantity: 2 }], { discount_code: 'save10' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ subtotal: 50, discount_rate: 10, total: 45 });
  });
});
