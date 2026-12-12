require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../config/database');

(async () => {
  try {
    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await pool.query(sql);
    console.log('Database schema applied.');
    if (process.env.ADMIN_USERNAME) {
      const r = await pool.query("UPDATE users SET role='admin' WHERE username_key=$1", [process.env.ADMIN_USERNAME.trim().toLowerCase()]);
      console.log(r.rowCount ? 'Администратор назначен.' : 'ADMIN_USERNAME: такого пользователя нет — сначала зарегистрируйтесь на сайте.');
    }
  } catch (err) {
    console.error('Migration failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
