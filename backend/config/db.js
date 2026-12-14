// config/db.js
const { Pool } = require('pg');
const logger = require('../utils/logger');
require('dotenv').config();

const isProduction = process.env.NODE_ENV === 'production';

if (!process.env.DB_PASSWORD) {
  if (isProduction) throw new Error('DB_PASSWORD is required in production');
  logger.warn('DB_PASSWORD is not set; local development connection may fail.');
}

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'azmoonik_myapp_db',
  user: process.env.DB_USER || 'azmoonik_myapp_user',
  password: process.env.DB_PASSWORD,
  max: Number(process.env.DB_POOL_MAX || 10),
  min: Number(process.env.DB_POOL_MIN || 0),
  idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT_MS || 30000),
  connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT_MS || 5000),
  statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT_MS || 30000),
  query_timeout: Number(process.env.DB_QUERY_TIMEOUT_MS || 30000),
  application_name: process.env.DB_APPLICATION_NAME || 'azmoonik-backend',
});

pool.on('error', (err) => {
  // خارج کردن process روی خطای idle باعث downtime ناگهانی می‌شد؛ PM2 لازم نیست برای هر خطای idle ری‌استارت کند.
  logger.error('Unexpected error on idle PostgreSQL client:', err.message);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};
