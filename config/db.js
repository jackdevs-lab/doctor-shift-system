const { Pool } = require('pg');
class Database {
constructor() {
this.pool = new Pool({
user: process.env.DB_USER || 'postgres',
host: process.env.DB_HOST || 'localhost',
database: process.env.DB_NAME || 'hospital_shifts',
password: process.env.DB_PASSWORD || 'postgres',
port: process.env.DB_PORT || 5432,
max: 20,
idleTimeoutMillis: 30000,
connectionTimeoutMillis: 2000,
});
this.pool.on('error', (err) => {
console.error('Unexpected database error:', err);
});
}
async connect() {
try {
const client = await this.pool.connect();
console.log('Database connection established');
client.release();
return true;
} catch (err) {
console.error('Database connection failed:', err);
throw err;
}
}
async query(text, params) {
const start = Date.now();
try {
const result = await this.pool.query(text, params);
const duration = Date.now() - start;
if (process.env.NODE_ENV === 'development') {
console.log('Executed query', { text, duration, rows: result.rowCount });
}
return result;
} catch (err) {
console.error('Database query error:', err);
throw err;
}
}
async transaction(callback) {
const client = await this.pool.connect();
try {
await client.query('BEGIN');
const result = await callback(client);
await client.query('COMMIT');
return result;
} catch (err) {
await client.query('ROLLBACK');
throw err;
} finally {
client.release();
}
}
}
module.exports = new Database();