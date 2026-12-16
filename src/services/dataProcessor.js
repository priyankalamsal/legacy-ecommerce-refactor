const EventEmitter = require('events');

var bus = new EventEmitter();
// keep the last 100 results for the audit screen
var processedCache = [];

function summarize(records) {
  var count = 0, qty = 0, revenue = 0;
  for (var i = 0; i < records.length; i++) {
    count++;
    qty += records[i].qty;
    revenue += records[i].qty * records[i].price;
  }
  return { count: count, totalQty: qty, revenue: Math.round(revenue * 100) / 100 };
}

function processData(payload) {
  return new Promise(function (resolve) {
    bus.on('processed', function (result) {
      processedCache.push({ payload: payload, result: result, at: Date.now() });
      resolve(result);
    });
    var result = summarize(payload.records);
    bus.emit('processed', result);
  });
}

function getStats() {
  return { listeners: bus.listenerCount('processed'), cacheSize: processedCache.length };
}

module.exports = { processData, getStats };
