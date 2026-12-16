// Recent results kept for the audit screen. Bounded so memory stays flat
// no matter how many requests the service handles.
const MAX_RECENT_RESULTS = 100;
const recentResults = [];

function roundToCents(amount) {
  return Math.round(amount * 100) / 100;
}

function summarize(records) {
  let totalQty = 0;
  let revenue = 0;
  for (const { qty, price } of records) {
    totalQty += qty;
    revenue += qty * price;
  }
  return { count: records.length, totalQty, revenue: roundToCents(revenue) };
}

function remember(result) {
  // Store only the small summary, never the caller's (possibly large) payload.
  recentResults.push({ result, at: Date.now() });
  if (recentResults.length > MAX_RECENT_RESULTS) recentResults.shift();
}

/**
 * Summarizes a batch of records. Synchronous and allocation-bounded: the
 * legacy version registered a new EventEmitter listener per call that was
 * never removed, so every call re-ran all previous listeners and the cache
 * grew quadratically until the process was OOM-killed.
 */
function processData(payload) {
  const result = summarize(payload.records);
  remember(result);
  return result;
}

function getRecentResults() {
  return [...recentResults];
}

function getStats() {
  return { listeners: 0, cacheSize: recentResults.length };
}

module.exports = { processData, getStats, getRecentResults, MAX_RECENT_RESULTS };
