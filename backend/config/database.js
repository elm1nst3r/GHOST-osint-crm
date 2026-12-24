// File: backend/config/database.js
const { Pool, types } = require('pg');

// Send DATE columns as the plain day ("2026-06-15"). By default pg turns them
// into midnight in the server's time zone, which reads as the day before in
// some browsers, and in the edit forms when the server is east of UTC.
types.setTypeParser(types.builtins.DATE, (value) => value);

// Database connection pool
const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'db',
  database: process.env.DB_NAME || 'osint_crm_db',
  password: process.env.DB_PASSWORD,
  port: parseInt(process.env.DB_PORT || '5432', 10),
});

module.exports = {
  pool
};