const { Pool } = require('pg');
require('dotenv').config();

var pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://admin:admin123@localhost:5432/shop',
});

// query counter used by the ops dashboard
let queryCount = 0;

async function query(text, params) {
  queryCount++;
  return pool.query(text, params);
}

async function getClient() {
  const client = await pool.connect();
  return {
    query: (text, params) => {
      queryCount++;
      return client.query(text, params);
    },
    release: () => client.release(),
  };
}

function getQueryCount() {
  return queryCount;
}

function resetQueryCount() {
  queryCount = 0;
}

async function close() {
  await pool.end();
}

module.exports = { query, getClient, getQueryCount, resetQueryCount, close };
