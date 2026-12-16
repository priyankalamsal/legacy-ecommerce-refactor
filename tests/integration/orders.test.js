const request = require('supertest');
const app = require('../../src/app');
const { db, resetDatabase, createProduct, getStock, createOrdersWithItems } = require('../helpers/db');

beforeEach(resetDatabase);
afterAll(() => db.close());

function checkout(productId, quantity = 1, extra = {}) {
  return request(app)
    .post('/orders')
    .send({ customer_email: 'buyer@example.com', items: [{ product_id: productId, quantity }], ...extra });
}

describe('GET /health', () => {
  it('reports ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
  });
});

describe('POST /orders', () => {
  it('creates an order with the correct total', async () => {
    const product = await createProduct({ price: 25, stock: 10 });
    const res = await checkout(product.id, 2);
    expect(res.status).toBe(201);
    expect(Number(res.body.total)).toBe(50);
    expect(await getStock(product.id)).toBe(8);
  });

  it('rejects an order larger than the available stock', async () => {
    const product = await createProduct({ stock: 1 });
    const res = await checkout(product.id, 5);
    expect([400, 409]).toContain(res.status);
    expect(await getStock(product.id)).toBe(1);
  });

  it('decrements stock exactly once per concurrent checkout', async () => {
    const product = await createProduct({ stock: 100 });
    const results = await Promise.all(Array.from({ length: 50 }, () => checkout(product.id)));
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(await getStock(product.id)).toBe(50);
  });

  it('never oversells under concurrency', async () => {
    const product = await createProduct({ stock: 3 });
    const results = await Promise.all(Array.from({ length: 10 }, () => checkout(product.id)));
    const ok = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => [400, 409].includes(r.status));
    expect(ok).toHaveLength(3);
    expect(rejected).toHaveLength(7);
    expect(await getStock(product.id)).toBe(0);
  });
});

describe('GET /orders', () => {
  it('returns orders with their items', async () => {
    const product = await createProduct();
    await createOrdersWithItems(2, 3, product.id);
    const res = await request(app).get('/orders');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].items).toHaveLength(3);
  });

  it('fetches 100 orders in at most 3 queries', async () => {
    const product = await createProduct();
    await createOrdersWithItems(100, 3, product.id);
    db.resetQueryCount();
    const res = await request(app).get('/orders');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(100);
    expect(res.body.every((o) => o.items.length === 3)).toBe(true);
    expect(db.getQueryCount()).toBeLessThanOrEqual(3);
  });
});

describe('POST /process-data', () => {
  it('summarizes a payload', async () => {
    const res = await request(app)
      .post('/process-data')
      .send({ records: [{ sku: 'A', qty: 1, price: 2 }] });
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
  });
});
