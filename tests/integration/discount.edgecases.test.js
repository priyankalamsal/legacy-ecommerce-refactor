// New tests written during the refactor (Phase 6): a table of edge-case
// inputs fed through the discount logic, directly and via checkout.
const request = require('supertest');
const app = require('../../src/app');
const { calculateDiscount, getDiscountRate } = require('../../src/services/discountCalculator');
const { db, resetDatabase, createProduct } = require('../helpers/db');

beforeEach(resetDatabase);
afterAll(() => db.close());

const VALID_CASES = [
  // [total, rate, expected]
  [100, 0, 100],
  [100, 100, 0],
  [0, 0, 0],
  [0, 50, 0],
  [100, 10, 90],
  [100, 25, 75],
  [99.99, 50, 50], // 49.995 rounds half-up to 50.00
  [19.99, 15, 16.99],
  [10, 33, 6.7],
  [1.005, 0, 1.01], // floating-point trap: naive rounding gives 1.00
  [0.01, 50, 0.01], // 0.005 rounds up, never below a cent
  [1000000, 12.5, 875000],
];

const INVALID_CASES = [
  // [total, rate, errorType]
  [-0.01, 10, RangeError],
  [-100, 0, RangeError],
  [100, -1, RangeError],
  [100, 100.01, RangeError],
  [NaN, 10, TypeError],
  [100, Infinity, TypeError],
  ['100', 10, TypeError],
  [100, undefined, TypeError],
];

describe('calculateDiscount edge cases', () => {
  it.each(VALID_CASES)('total %p at %p%% -> %p', (total, rate, expected) => {
    expect(calculateDiscount(total, rate)).toBe(expected);
  });

  it.each(INVALID_CASES)('total %p at rate %p throws %p', (total, rate, errorType) => {
    expect(() => calculateDiscount(total, rate)).toThrow(errorType);
  });

  it('never returns a negative amount or more than the original', () => {
    for (let rate = 0; rate <= 100; rate += 0.5) {
      const result = calculateDiscount(123.45, rate);
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThanOrEqual(123.45);
    }
  });
});

describe('getDiscountRate edge cases', () => {
  it.each([
    ['SAVE10', 10],
    ['save10', 10],
    ['  HALF ', 50],
    ['FREE', 100],
    ['', 0],
    ['   ', 0],
    [null, 0],
    [undefined, 0],
    [42, 0],
    ['toString', 0], // must not resolve inherited object properties
    ['SAVE99', 0],
  ])('%p -> %p', (code, expected) => {
    expect(getDiscountRate(code)).toBe(expected);
  });
});

describe('discounts through checkout', () => {
  it.each([
    [undefined, 59.97],
    ['SAVE25', 44.98],
    ['HALF', 29.99], // 29.985 -> 29.99
    ['FREE', 0],
    ['BOGUS', 59.97],
  ])('code %p on 3 x 19.99 charges %p', async (code, expectedTotal) => {
    const product = await createProduct({ price: 19.99, stock: 10 });
    const res = await request(app)
      .post('/orders')
      .send({ customer_email: 'd@example.com', items: [{ product_id: product.id, quantity: 3 }], discount_code: code });

    expect(res.status).toBe(201);
    expect(res.body.subtotal).toBe(59.97);
    expect(res.body.total).toBe(expectedTotal);
  });
});
