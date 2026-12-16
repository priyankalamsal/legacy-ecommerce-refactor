const express = require('express');
const db = require('./db');
const ordersController = require('./controllers/ordersController');
const dataController = require('./controllers/dataController');

const app = express();
app.use(express.json());

app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (e) {
    res.status(500).json({ status: 'error' });
  }
});

app.post('/orders', ordersController.checkout);
app.get('/orders', ordersController.listOrders);
app.post('/process-data', dataController.processData);
app.get('/metrics/memory', dataController.memoryUsage);

module.exports = app;
