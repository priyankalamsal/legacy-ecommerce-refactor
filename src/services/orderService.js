const db = require('../db');
const { reserveStock } = require('./inventoryService');
const { getDiscountRate, calculateDiscount, roundToCents } = require('./discountCalculator');
const orderRepository = require('../models/orderRepository');
const { ValidationError } = require('../errors');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateOrderRequest({ customerEmail, items }) {
  const problems = [];
  if (typeof customerEmail !== 'string' || !EMAIL_PATTERN.test(customerEmail)) {
    problems.push('customer_email must be a valid email address');
  }
  if (!Array.isArray(items) || items.length === 0) {
    problems.push('items must be a non-empty array');
  } else if (!items.every(isValidLine)) {
    problems.push('each item needs a positive integer product_id and quantity');
  }
  if (problems.length > 0) throw new ValidationError('Invalid order', problems);
}

function isValidLine(item) {
  return (
    item !== null &&
    typeof item === 'object' &&
    Number.isInteger(item.product_id) && item.product_id > 0 &&
    Number.isInteger(item.quantity) && item.quantity > 0
  );
}

function priceOrder(lines, discountCode) {
  const subtotal = roundToCents(lines.reduce((sum, l) => sum + l.unit_price * l.quantity, 0));
  const discountRate = getDiscountRate(discountCode);
  return { subtotal, discountRate, total: calculateDiscount(subtotal, discountRate) };
}

async function withTransaction(work) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Places an order: validates input, reserves stock atomically, prices the
 * order and persists it, all in one transaction. HTTP-agnostic, so the same
 * logic can be called from a queue worker or a CLI.
 */
async function placeOrder({ customerEmail, items, discountCode }) {
  validateOrderRequest({ customerEmail, items });
  return withTransaction(async (client) => {
    const lines = await reserveStock(client, items);
    const pricing = priceOrder(lines, discountCode);
    const order = await orderRepository.insertOrder(client, { customerEmail, ...pricing });
    order.items = await orderRepository.insertOrderItems(client, order.id, lines);
    return order;
  });
}

module.exports = { placeOrder, priceOrder, validateOrderRequest };
