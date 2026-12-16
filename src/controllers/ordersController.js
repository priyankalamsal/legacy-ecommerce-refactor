const db = require('../db');
const orderService = require('../services/orderService');

async function checkout(req, res) {
  try {
    await orderService.processOrder(req, res);
  } catch (e) {
    console.log(e);
    res.status(500).json({ error: 'something went wrong' });
  }
}

async function listOrders(req, res) {
  try {
    var result = await db.query('SELECT * FROM orders ORDER BY id');
    var orders = result.rows;
    for (var i = 0; i < orders.length; i++) {
      var items = await db.query('SELECT * FROM order_items WHERE order_id = $1', [orders[i].id]);
      orders[i].items = items.rows;
    }
    res.json(orders);
  } catch (e) {
    console.log(e);
    res.status(500).json({ error: 'something went wrong' });
  }
}

module.exports = { checkout, listOrders };
