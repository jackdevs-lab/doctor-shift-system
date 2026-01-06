require('dotenv').config();
const bcrypt = require('bcrypt');
const db = require('./config/db');

async function createDoctor() {
  const email = 'doctor@hospital.local';
  const password = 'Doctor2026!';
  const fullName = 'Dr. Test Doctor';
  const department = 'Emergency Room'; // Matches a seeded department name

  try {
    const hash = await bcrypt.hash(password, 10);
    console.log('Generated hash:', hash);

    const deptResult = await db.query('SELECT id FROM departments WHERE name = $1', [department]);
    if (deptResult.rows.length === 0) {
      throw new Error('Department not found');
    }
    const departmentId = deptResult.rows[0].id;

    await db.query(
      `INSERT INTO users (email, password_hash, full_name, role, department, is_active)
       VALUES ($1, $2, $3, 'doctor', $4, true)
       ON CONFLICT (email) DO UPDATE
       SET password_hash = $2, full_name = $3, department = $4, is_active = true`,
      [email.toLowerCase(), hash, fullName, departmentId]
    );

    console.log('SUCCESS: Doctor created/updated!');
    console.log('Login with:');
    console.log('Email: doctor@hospital.local');
    console.log('Password: Doctor2026!');
  } catch (err) {
    console.error('Error:', err);
  } finally {
    process.exit();
  }
}

createDoctor();