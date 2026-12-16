const dataProcessor = require('../services/dataProcessor');

function isValidRecord(record) {
  return (
    record !== null &&
    typeof record === 'object' &&
    Number.isFinite(record.qty) &&
    Number.isFinite(record.price)
  );
}

function processData(req, res) {
  const records = req.body && req.body.records;
  if (!Array.isArray(records) || !records.every(isValidRecord)) {
    return res.status(400).json({ error: 'records must be an array of { qty: number, price: number }' });
  }
  res.json(dataProcessor.processData({ records }));
}

function memoryUsage(req, res) {
  if (req.query.gc === 'true' && typeof global.gc === 'function') {
    global.gc();
  }
  const { rss, heapUsed, heapTotal } = process.memoryUsage();
  res.json({ rss, heapUsed, heapTotal, gcAvailable: typeof global.gc === 'function' });
}

module.exports = { processData, memoryUsage };
