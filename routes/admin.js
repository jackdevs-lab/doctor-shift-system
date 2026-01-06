const express = require('express');
const router = express.Router();
const db = require('../config/db');
// Get all users
router.get('/users', async (req, res) => {
try {
const result = await db.query(
`SELECT 
id, email, full_name, role, department, 
is_active, created_at, updated_at
FROM users 
ORDER BY role, full_name`
);
res.json(result.rows);
} catch (error) {
console.error('Get users error:', error);
res.status(500).json({ error: 'Internal server error' });
}
});
// Create new user
router.post('/users', async (req, res) => {
try {
const { email, password, fullName, role, department } = req.body;
if (!email || !password || !fullName || !role) {
return res.status(400).json({ error: 'Missing required fields' });
}
// Check if user already exists
const existing = await db.query(
'SELECT id FROM users WHERE email = $1',
[email.toLowerCase()]
);
if (existing.rows.length > 0) {
return res.status(409).json({ error: 'User already exists' });
}
    
    // Hash password
    const bcrypt = require('bcrypt');
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);
    
    // Create user
    const result = await db.query(
      `INSERT INTO users 
       (email, password_hash, full_name, role, department)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, email, full_name, role, department, created_at`,
      [email.toLowerCase(), passwordHash, fullName, role, department]
    );
    
    res.json({
      success: true,
      user: result.rows[0]
    });
    
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Update user
router.put('/users/:id', async (req, res) => {
  try {
    const userId = req.params.id;
    const { email, fullName, role, department, isActive } = req.body;
    
    const updates = [];
    const values = [];
    let paramCount = 1;
    
    if (email) {
      updates.push(`email = $${paramCount}`);
      values.push(email.toLowerCase());
      paramCount++;
    }
    
    if (fullName) {
      updates.push(`full_name = $${paramCount}`);
      values.push(fullName);
      paramCount++;
    }
    if (role) {
      updates.push(`role = $${paramCount}`);
      values.push(role);
      paramCount++;
    }
    
    if (department !== undefined) {
      updates.push(`department = $${paramCount}`);
      values.push(department);
      paramCount++;
    }
    
    if (isActive !== undefined) {
      updates.push(`is_active = $${paramCount}`);
      values.push(isActive);
      paramCount++;
    }
    
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    
    values.push(userId);
    
    const query = `
      UPDATE users 
      SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $${paramCount}
      RETURNING id, email, full_name, role, department, is_active, updated_at
    `;
    
    const result = await db.query(query, values);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    res.json({
      success: true,
      user: result.rows[0]
    });
    
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Get audit logs
router.get('/audit-logs', async (req, res) => {
  try {
    const { startDate, endDate, userId, actionType, limit = 100 } = req.query;
    
    let query = `
      SELECT 
        al.*,
        u.email as user_email,
        u.full_name as user_name
      FROM audit_logs al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE 1=1
    `;
    
    const params = [];
    let paramCount = 1;
    
    if (startDate) {
      query += ` AND al.timestamp >= $${paramCount}`;
      params.push(startDate);
      paramCount++;
    }
    
    if (endDate) {
      query += ` AND al.timestamp <= $${paramCount}`;
      params.push(endDate);
      paramCount++;
    }
    
    if (userId) {
      query += ` AND al.user_id = $${paramCount}`;
      params.push(userId);
      paramCount++;
    }
    
    if (actionType) {
      query += ` AND al.action_type = $${paramCount}`;
      params.push(actionType);
      paramCount++;
    }
    
    query += ` ORDER BY al.timestamp DESC LIMIT $${paramCount}`;
    params.push(parseInt(limit));
    
    const result = await db.query(query, params);
    
    res.json(result.rows);
  } catch (error) {
    console.error('Get audit logs error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Get reports data
router.get('/reports', async (req, res) => {
  try {
    const { startDate, endDate, departmentId, doctorId } = req.query;
    
    // Base query for attendance summary
    let query = `
      SELECT 
        u.id as doctor_id,
        u.full_name as doctor_name,
        u.department,
        COUNT(DISTINCT s.id) as total_shifts,
        COUNT(DISTINCT CASE WHEN s.status = 'completed' THEN s.id END) as completed_shifts,
        COUNT(DISTINCT CASE WHEN s.status = 'missed' THEN s.id END) as missed_shifts,
        COUNT(DISTINCT CASE WHEN s.status = 'exception' THEN s.id END) as exception_shifts,
        COUNT(DISTINCT CASE WHEN a.late_check_in = true THEN s.id END) as late_checkins,
        COUNT(DISTINCT CASE WHEN a.early_check_out = true THEN s.id END) as early_checkouts,
        SUM(
          CASE 
            WHEN a.check_in IS NOT NULL AND a.check_out IS NOT NULL 
            THEN EXTRACT(EPOCH FROM (a.check_out - a.check_in))/3600
            ELSE 0 
          END
        ) as total_hours_worked,
        AVG(
          CASE 
            WHEN a.check_in IS NOT NULL 
            THEN EXTRACT(EPOCH FROM (a.check_in - (s.date + s.start_time)))/60
          END
        ) as avg_checkin_delay_minutes
      FROM users u
      LEFT JOIN shifts s ON u.id = s.doctor_id
      LEFT JOIN attendance a ON s.id = a.shift_id
      WHERE u.role = 'doctor' AND u.is_active = true
    `;
    
    const params = [];
    let paramCount = 1;
    
    if (startDate) {
      query += ` AND s.date >= $${paramCount}`;
      params.push(startDate);
      paramCount++;
    }
    
    if (endDate) {
      query += ` AND s.date <= $${paramCount}`;
      params.push(endDate);
      paramCount++;
    }
    
    if (departmentId) {
      query += ` AND s.department_id = $${paramCount}`;
      params.push(departmentId);
      paramCount++;
    }
    
    if (doctorId) {
      query += ` AND u.id = $${paramCount}`;
      params.push(doctorId);
      paramCount++;
    }
    
    query += ` 
      GROUP BY u.id, u.full_name, u.department
      ORDER BY u.full_name
    `;
    
    const summaryResult = await db.query(query, params);
    
    // Get detailed attendance data
    const detailQuery = `
      SELECT 
        s.date,
        u.full_name as doctor_name,
        d.name as department_name,
        s.start_time,
        s.end_time,
        s.status,
        a.check_in,
        a.check_out,
        a.late_check_in,
        a.early_check_out,
        a.manual_override,
        a.override_reason,
        EXTRACT(EPOCH FROM (a.check_out - a.check_in))/3600 as hours_worked
      FROM shifts s
      LEFT JOIN users u ON s.doctor_id = u.id
      LEFT JOIN departments d ON s.department_id = d.id
      LEFT JOIN attendance a ON s.id = a.shift_id
      WHERE u.role = 'doctor' AND u.is_active = true
      ${startDate ? `AND s.date >= $${paramCount}` : ''}
      ${endDate ? `AND s.date <= $${paramCount + (startDate ? 1 : 0)}` : ''}
      ORDER BY s.date DESC, u.full_name
      LIMIT 500
    `;
    
    const detailResult = await db.query(detailQuery, params);
    
    res.json({
      summary: summaryResult.rows,
      details: detailResult.rows,
      generated: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Get reports error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Generate CSV export
router.get('/export-csv', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    
    const query = `
      SELECT 
        s.date,
        u.full_name as doctor_name,
        d.name as department_name,
        s.start_time,
        s.end_time,
        s.status,
        a.check_in,
        a.check_out,
        a.late_check_in,
        a.early_check_out,

        a.manual_override,
        a.override_reason,
        EXTRACT(EPOCH FROM (a.check_out - a.check_in))/3600 as hours_worked
      FROM shifts s
      LEFT JOIN users u ON s.doctor_id = u.id
      LEFT JOIN departments d ON s.department_id = d.id
      LEFT JOIN attendance a ON s.id = a.shift_id
      WHERE u.role = 'doctor'
      AND s.date >= $1
      AND s.date <= $2
      ORDER BY s.date, u.full_name
    `;
    
    const result = await db.query(query, [startDate || '2023-01-01', endDate || '2023-12-31']);
    
    // Convert to CSV
    const headers = [
      'Date', 'Doctor Name', 'Department', 'Start Time', 'End Time', 'Status',
      'Check In', 'Check Out', 'Late Check-in', 'Early Check-out',
      'Manual Override', 'Override Reason', 'Hours Worked'
    ];
    
    let csv = headers.join(',') + '\n';
    
    for (const row of result.rows) {
      const values = headers.map(header => {
        const value = row[header.toLowerCase().replace(/ /g, '_')];
        // Escape quotes and wrap in quotes if contains comma
        const strValue = value === null || value === undefined ? '' : String(value);
        return strValue.includes(',') ? `"${strValue.replace(/"/g, '""')}"` : strValu
e;
      });
      csv += values.join(',') + '\n';
    }
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=attendance-${startDate}-to-${endDate}.csv`);
    res.send(csv);
    
  } catch (error) {
    console.error('Export CSV error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
module.exports = router;