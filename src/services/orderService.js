const db = require('../db');
const discount = require('./discountCalculator');
const { reserveStock } = require('./inventoryService');
const { AppError } = require('../errors');

// main checkout flow
async function processOrder(req, res) {
  var b = req.body;
  if (!b.customer_email) {
    res.status(400).json({ error: 'email required' });
    return;
  }
  if (!b.items || b.items.length == 0) {
    res.status(400).json({ error: 'no items' });
    return;
  }
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    var lines = await reserveStock(client, b.items);
    var t = 0;
    for (var i = 0; i < lines.length; i++) {
      t = t + lines[i].unit_price * lines[i].quantity;
    }
    var d = discount.getDiscountRate(b.discount_code);
    var total = discount.calculateDiscount(t, d);
    var o = await client.query(
      'INSERT INTO orders (customer_email, subtotal, discount_rate, total) VALUES ($1, $2, $3, $4) RETURNING *',
      [b.customer_email, t, d, total]
    );
    var order = o.rows[0];
    for (var j = 0; j < lines.length; j++) {
      await client.query(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)',
        [order.id, lines[j].product_id, lines[j].quantity, lines[j].unit_price]
      );
    }
    await client.query('COMMIT');
    order.items = lines;
    res.status(201).json(order);
  } catch (err) {
    await client.query('ROLLBACK');
    if (err instanceof AppError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { processOrder };
