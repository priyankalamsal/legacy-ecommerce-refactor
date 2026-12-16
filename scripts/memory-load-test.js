// Sends 10,000 sequential requests to POST /process-data and checks that heap
// usage after GC stays within 15% of the baseline.
//
// Usage: node scripts/memory-load-test.js [baseUrl] [requests]
// The server must run with --expose-gc (the Docker image does).
const BASE_URL = process.argv[2] || 'http://localhost:3000';
const REQUESTS = Number(process.argv[3]) || 10000;
const MAX_GROWTH = 0.15;

const payload = JSON.stringify({
  records: Array.from({ length: 50 }, (_, i) => ({ sku: `SKU-${i}`, qty: i + 1, price: 9.99 })),
});

async function heapAfterGc() {
  // Two passes let objects with finalizers get collected too.
  await fetch(`${BASE_URL}/metrics/memory?gc=true`);
  const res = await fetch(`${BASE_URL}/metrics/memory?gc=true`);
  return res.json();
}

async function main() {
  // Warm up so JIT and module caches don't count as growth.
  for (let i = 0; i < 500; i++) await post();
  const baseline = await heapAfterGc();
  if (!baseline.gcAvailable) console.warn('Warning: server is not running with --expose-gc');

  const started = Date.now();
  for (let i = 0; i < REQUESTS; i++) await post();
  const after = await heapAfterGc();

  const growth = (after.heapUsed - baseline.heapUsed) / baseline.heapUsed;
  const mb = (bytes) => (bytes / 1024 / 1024).toFixed(2);
  console.log(`Requests:  ${REQUESTS} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  console.log(`Heap used: ${mb(baseline.heapUsed)} MB -> ${mb(after.heapUsed)} MB (${(growth * 100).toFixed(1)}%)`);
  console.log(`RSS:       ${mb(baseline.rss)} MB -> ${mb(after.rss)} MB`);

  if (growth > MAX_GROWTH) {
    console.error(`FAIL: heap grew more than ${MAX_GROWTH * 100}%`);
    process.exit(1);
  }
  console.log('PASS: memory is stable');
}

async function post() {
  const res = await fetch(`${BASE_URL}/process-data`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
  });
  if (!res.ok) throw new Error(`Unexpected status ${res.status}`);
  await res.arrayBuffer();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
