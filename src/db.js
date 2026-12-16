const { Pool } = require('pg');
require('dotenv').config();

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });

// Counts every query issued through this module (used by the N+1 tests).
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
