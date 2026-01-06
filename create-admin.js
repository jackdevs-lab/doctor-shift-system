require('dotenv').config();
const bcrypt = require('bcrypt');
const db = require('./config/db');

async function createAdmin() {
  const email = 'admin@hospital.local';
  const password = 'Admin2026!';
  const fullName = 'Main Administrator';

  try {
    // Generate proper hash in Node
    const hash = await bcrypt.hash(password, 10);
    console.log('Generated hash:', hash);

    // Upsert the user (create or update)
    await db.query(
      `INSERT INTO users (email, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, 'admin', true)
       ON CONFLICT (email) DO UPDATE
       SET password_hash = $2, full_name = $3, is_active = true`,
      [email.toLowerCase(), hash, fullName]
    );

    console.log('SUCCESS: Admin user ready!');
    console.log('Login with:');
    console.log('Email: admin@hospital.local');
    console.log('Password: Admin2026!');
  } catch (err) {
    console.error('Error:', err);
  } finally {
    process.exit();
  }
}

createAdmin();