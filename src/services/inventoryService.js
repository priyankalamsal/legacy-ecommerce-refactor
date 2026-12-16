const { NotFoundError, OutOfStockError } = require('../errors');

// Combine duplicate product lines and sort by id. Locking rows in one fixed
// order means two multi-item orders can never deadlock on each other.
function normalizeItems(items) {
  const quantities = new Map();
  for (const { product_id: productId, quantity } of items) {
    quantities.set(productId, (quantities.get(productId) || 0) + quantity);
  }
  return [...quantities.entries()]
    .sort(([a], [b]) => a - b)
    .map(([productId, quantity]) => ({ productId, quantity }));
}

/**
 * Atomically reserves stock for every line. Must run inside a transaction:
 * the conditional UPDATE takes a row lock, re-reads the committed stock and
 * only succeeds if enough is left, so concurrent checkouts serialize per row.
 */
async function reserveStock(client, items) {
  const lines = [];
  for (const { productId, quantity } of normalizeItems(items)) {
    const result = await client.query(
      `UPDATE products SET stock = stock - $1
       WHERE id = $2 AND stock >= $1
       RETURNING id, price`,
      [quantity, productId]
    );
    if (result.rowCount === 0) {
      const exists = await client.query('SELECT 1 FROM products WHERE id = $1', [productId]);
      if (exists.rowCount === 0) throw new NotFoundError(`Product ${productId} not found`);
      throw new OutOfStockError(productId);
    }
    lines.push({ product_id: productId, quantity, unit_price: Number(result.rows[0].price) });
  }
  return lines;
}

module.exports = { reserveStock, normalizeItems };
