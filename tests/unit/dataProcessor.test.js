const { processData, getStats } = require('../../src/services/dataProcessor');

const payload = {
  records: [
    { sku: 'A', qty: 2, price: 10 },
    { sku: 'B', qty: 1, price: 5.5 },
  ],
};

describe('dataProcessor', () => {
  it('summarizes records', async () => {
    const result = await processData(payload);
    expect(result).toEqual({ count: 2, totalQty: 3, revenue: 25.5 });
  });

  it('does not retain resources across repeated calls', async () => {
    for (let i = 0; i < 1000; i++) {
      await processData(payload);
    }
    const stats = getStats();
    expect(stats.listeners).toBeLessThanOrEqual(1);
    expect(stats.cacheSize).toBeLessThanOrEqual(100);
  });
});
