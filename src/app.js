const express = require('express');
const db = require('./db');
const logger = require('./logger');
const ordersController = require('./controllers/ordersController');
const dataController = require('./controllers/dataController');

const app = express();
app.use(express.json());

app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'error', db: 'unreachable' });
  }
});

app.post('/orders', ordersController.checkout);
app.get('/orders', ordersController.listOrders);
app.post('/process-data', dataController.processData);
app.get('/metrics/memory', dataController.memoryUsage);

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON body' });
  }
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message, ...(err.details && { details: err.details }) });
  }
  logger.error('Unhandled error', { error: err.message, stack: err.stack, path: req.path });
  res.status(500).json({ error: 'Internal Server Error' });
});

module.exports = app;
