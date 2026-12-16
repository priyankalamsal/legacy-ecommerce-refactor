const dataProcessor = require('../services/dataProcessor');

async function processData(req, res) {
  if (!req.body || !Array.isArray(req.body.records)) {
    return res.status(400).json({ error: 'records must be an array' });
  }
  var result = await dataProcessor.processData(req.body);
  res.json(result);
}

module.exports = { processData };
