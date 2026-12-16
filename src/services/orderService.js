const db = require('../db');
const discount = require('./discountCalculator');

// main checkout flow
async function processOrder(req, res) {
  var b = req.body;
  console.log('processing order ' + JSON.stringify(b));
  if (!b.customer_email) {
    res.status(400).json({ error: 'email required' });
    return;
  }
  if (!b.items || b.items.length == 0) {
    res.status(400).json({ error: 'no items' });
    return;
  }
  var t = 0;
  var lines = [];
  var tmp = null;
  for (var i = 0; i < b.items.length; i++) {
    var it = b.items[i];
    var r = await db.query('SELECT * FROM products WHERE id = $1', [it.product_id]);
    var p = r.rows[0];
    if (!p) {
      res.status(404).json({ error: 'product not found' });
      return;
    }
    if (p.stock < it.quantity) {
      res.status(409).json({ error: 'not enough stock' });
      return;
    }
    // look up the price again in case it changed
    var pr = await db.query('SELECT price FROM products WHERE id = $1', [p.id]);
    var price = pr.rows[0].price;
    var newStock = p.stock - it.quantity;
    await db.query('UPDATE products SET stock = $1 WHERE id = $2', [newStock, p.id]);
    t = t + price * it.quantity;
    lines.push({ product_id: p.id, quantity: it.quantity, unit_price: price });
  }
  var d = discount.getDiscountRate(b.discount_code);
  var total = discount.calculateDiscount(t, d);
  var o = await db.query(
    'INSERT INTO orders (customer_email, subtotal, discount_rate, total) VALUES ($1, $2, $3, $4) RETURNING *',
    [b.customer_email, t, d, total]
  );
  var order = o.rows[0];
  for (var j = 0; j < lines.length; j++) {
    await db.query(
      'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)',
      [order.id, lines[j].product_id, lines[j].quantity, lines[j].unit_price]
    );
  }
  console.log('order done ' + order.id);
  order.items = lines;
  res.status(201).json(order);
}

module.exports = { processOrder };
