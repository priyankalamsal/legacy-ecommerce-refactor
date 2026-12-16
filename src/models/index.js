const fs = require('fs');
const path = require('path');
const db = require('../db');

const SCHEMA_SQL = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

async function migrate() {
  await db.query(SCHEMA_SQL);
}

async function seedIfEmpty() {
  const result = await db.query('SELECT COUNT(*)::int AS count FROM products');
  if (result.rows[0].count > 0) return;
  await db.query(
    `INSERT INTO products (name, price, stock) VALUES
       ('Mechanical Keyboard', 79.99, 100),
       ('USB-C Hub', 25.00, 100),
       ('Laptop Stand', 39.50, 100)`
  );
}

module.exports = { migrate, seedIfEmpty };
