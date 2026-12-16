require('dotenv').config();
const http = require('http');
const app = require('./app');
const db = require('./db');
const { migrate, seedIfEmpty } = require('./models');

const PORT = Number(process.env.PORT) || 3000;
const server = http.createServer(app);

async function start() {
  try {
    await migrate();
    await seedIfEmpty();
    server.listen(PORT, () => console.log(`Order service listening on port ${PORT}`));
  } catch (err) {
    console.error('Startup failed:', err);
    process.exit(1);
  }
}

function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
