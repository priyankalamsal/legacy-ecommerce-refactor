require('dotenv').config();
const app = require('./app');
const { migrate, seedIfEmpty } = require('./models');

const PORT = process.env.PORT || 3000;

migrate()
  .then(() => seedIfEmpty())
  .then(() => {
    app.listen(PORT, () => console.log('listening on ' + PORT));
  });
