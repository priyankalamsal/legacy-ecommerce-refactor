const db = require('../db');

/**
 * Returns every order with its line items in a single round-trip.
 * The legacy controller ran 1 query for the orders plus 1 per order for its
 * items (N+1): 101 queries for 100 orders. Aggregating with json_agg keeps it
 * at exactly 1 query regardless of how many orders exist.
 */
async function findAllWithItems() {
  const result = await db.query(`
    SELECT
      o.id,
      o.customer_email,
      o.subtotal::float8      AS subtotal,
      o.discount_rate::float8 AS discount_rate,
      o.total::float8         AS total,
      o.created_at,
      COALESCE(
        json_agg(
          json_build_object(
            'id', oi.id,
            'product_id', oi.product_id,
            'quantity', oi.quantity,
            'unit_price', oi.unit_price::float8
          ) ORDER BY oi.id
        ) FILTER (WHERE oi.id IS NOT NULL),
        '[]'
      ) AS items
    FROM orders o
    LEFT JOIN order_items oi ON oi.order_id = o.id
    GROUP BY o.id
    ORDER BY o.id
  `);
  return result.rows;
}

async function insertOrder(client, { customerEmail, subtotal, discountRate, total }) {
  const result = await client.query(
    `INSERT INTO orders (customer_email, subtotal, discount_rate, total)
     VALUES ($1, $2, $3, $4)
     RETURNING id, customer_email, subtotal::float8 AS subtotal,
               discount_rate::float8 AS discount_rate, total::float8 AS total, created_at`,
    [customerEmail, subtotal, discountRate, total]
  );
  return result.rows[0];
}

// One multi-row INSERT instead of one INSERT per line item.
async function insertOrderItems(client, orderId, lines) {
  const result = await client.query(
    `INSERT INTO order_items (order_id, product_id, quantity, unit_price)
     SELECT $1, product_id, quantity, unit_price
     FROM UNNEST($2::int[], $3::int[], $4::numeric[]) AS t(product_id, quantity, unit_price)
     RETURNING id, product_id, quantity, unit_price::float8 AS unit_price`,
    [
      orderId,
      lines.map((l) => l.product_id),
      lines.map((l) => l.quantity),
      lines.map((l) => l.unit_price),
    ]
  );
  return result.rows;
}

module.exports = { findAllWithItems, insertOrder, insertOrderItems };
