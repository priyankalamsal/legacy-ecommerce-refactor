const db = require('../../src/db');
const { migrate } = require('../../src/models');

async function resetDatabase() {
  await migrate();
  await db.query('TRUNCATE order_items, orders, products RESTART IDENTITY CASCADE');
  db.resetQueryCount();
}

async function createProduct({ name = 'Widget', price = 25, stock = 100 } = {}) {
  const res = await db.query(
    'INSERT INTO products (name, price, stock) VALUES ($1, $2, $3) RETURNING *',
    [name, price, stock]
  );
  return res.rows[0];
}

async function getStock(productId) {
  const res = await db.query('SELECT stock FROM products WHERE id = $1', [productId]);
  return res.rows[0].stock;
}

// Inserts orders directly (bypassing checkout) for read-path tests.
async function createOrdersWithItems(orderCount, itemsPerOrder, productId) {
  await db.query(
    `INSERT INTO orders (customer_email, subtotal, discount_rate, total)
     SELECT 'bulk' || g || '@example.com', 30, 0, 30 FROM generate_series(1, $1) AS g`,
    [orderCount]
  );
  await db.query(
    `INSERT INTO order_items (order_id, product_id, quantity, unit_price)
     SELECT o.id, $2, 1, 10 FROM orders o CROSS JOIN generate_series(1, $1)`,
    [itemsPerOrder, productId]
  );
}

module.exports = { db, resetDatabase, createProduct, getStock, createOrdersWithItems };
