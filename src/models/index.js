const fs = require('fs');
const path = require('path');
const db = require('../db');

async function migrate() {
  var sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await db.query(sql);
}

async function seedIfEmpty() {
  var r = await db.query('SELECT COUNT(*) FROM products');
  if (r.rows[0].count == 0) {
    await db.query(
      "INSERT INTO products (name, price, stock) VALUES ('Mechanical Keyboard', 79.99, 100), ('USB-C Hub', 25.00, 100), ('Laptop Stand', 39.50, 100)"
    );
  }
}

module.exports = { migrate, seedIfEmpty };
