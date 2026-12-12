const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // DB_SSL=true — включить SSL (облачные базы); DB_SSL_REJECT_UNAUTHORIZED=false — не проверять сертификат (для Render)
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } : false,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

pool.on('error', (err) => console.error('Unexpected PostgreSQL pool error:', err));
module.exports = pool;
