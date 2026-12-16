require('dotenv').config();

// Point the suite at a dedicated database when one is provided.
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
