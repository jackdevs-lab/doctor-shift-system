const express = require('express');
const router = express.Router();
const db = require('../config/db');
// Get shifts for current user (doctor)
router.get('/my-shifts', async (req, res) => {
try {
const { startDate, endDate } = req.query;
let query = `
SELECT 
s.id, s.date, s.start_time, s.end_time, s.day_night, s.status,
d.name as department_name, d.code as department_code,
u.full_name as doctor_name,
a.check_in, a.check_out,
a.late_check_in, a.early_check_out
FROM shifts s
LEFT JOIN departments d ON s.department_id = d.id
LEFT JOIN users u ON s.doctor_id = u.id
LEFT JOIN attendance a ON s.id = a.shift_id
WHERE s.doctor_id = $1
`;
const params = [req.session.userId];
if (startDate && endDate) {
query += ' AND s.date BETWEEN $2 AND $3';
params.push(startDate, endDate);
} else {
// Default to next 7 days
query += ' AND s.date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL \'7 days\'';
}
query += ' ORDER BY s.date, s.start_time';
const result = await db.query(query, params);
res.json(result.rows);
} catch (error) {
console.error('Get shifts error:', error);
res.status(500).json({ error: 'Internal server error' });
}
});
// Get shifts for HR view (all shifts)
router.get('/all', async (req, res) => {
try {
const { date, departmentId } = req.query;
let query = `
SELECT 
s.id, s.date, s.start_time, s.end_time, s.day_night, s.status,
d.name as department_name, d.code as department_code, d.id as department_id,
u.full_name as doctor_name, u.id as doctor_id,
a.check_in, a.check_out,
a.late_check_in, a.early_check_out,
EXTRACT(EPOCH FROM (s.date + s.end_time) - (s.date + s.start_time))/3600 as duration_hours
FROM shifts s
LEFT JOIN departments d ON s.department_id = d.id
LEFT JOIN users u ON s.doctor_id = u.id
LEFT JOIN attendance a ON s.id = a.shift_id
WHERE 1=1
`;
const params = [];
let paramCount = 1;
if (date) {
query += ` AND s.date = $${paramCount}`;
params.push(date);
paramCount++;
} else {
query += ` AND s.date >= CURRENT_DATE - INTERVAL '1 day' AND s.date <= CURRENT_
DATE + INTERVAL '7 days'`;
}
if (departmentId) {
query += ` AND s.department_id = $${paramCount}`;
params.push(departmentId);
paramCount++;
}
query += ' ORDER BY s.date, s.start_time, d.name';
const result = await db.query(query, params);
res.json(result.rows);
} catch (error) {
console.error('Get all shifts error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Create new shift (HR/Admin only)
router.post('/', async (req, res) => {
  try {
    const { 
      date, 
      startTime, 
      endTime, 
      dayNight, 
      departmentId, 
      doctorId,
      isRecurring,
      recurringDays,
      recurringWeeks
    } = req.body;
    
    // Validate input
    if (!date || !startTime || !endTime || !departmentId || !doctorId) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    
    // Parse times
    const startDateTime = new Date(`${date}T${startTime}`);
    const endDateTime = new Date(`${date}T${endTime}`);
    
    if (endDateTime <= startDateTime) {
      return res.status(400).json({ error: 'End time must be after start time' });
    }
    
    // Check for overlapping shifts
    const overlapCheck = await db.query(
      `SELECT id FROM shifts 
       WHERE doctor_id = $1 
       AND status != 'missed'
       AND tstzrange(date + start_time, date + end_time, '[]') && 
           tstzrange($2::timestamp, $3::timestamp, '[]')`,
      [doctorId, `${date} ${startTime}`, `${date} ${endTime}`]
    );
    
    if (overlapCheck.rows.length > 0) {
      return res.status(409).json({ error: 'Shift overlaps with existing shift for this doctor' });
    }
// Single shift creation
    if (!isRecurring) {
      const result = await db.query(
        `INSERT INTO shifts 
         (date, start_time, end_time, day_night, department_id, doctor_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [date, startTime, endTime, dayNight || false, departmentId, doctorId, req.session.userId]
      );
      
      return res.json({ 
        success: true, 
        shiftId: result.rows[0].id 
      });
    }
    
    // Recurring shifts
    const createdShifts = [];
    const startDate = new Date(date);
    
    for (let week = 0; week < (recurringWeeks || 4); week++) {
      for (const dayIndex of (recurringDays || [])) {
        const shiftDate = new Date(startDate);
        shiftDate.setDate(startDate.getDate() + (week * 7) + (dayIndex - startDate.getDay()));
        
        if (shiftDate >= startDate) {
          const result = await db.query(
            `INSERT INTO shifts 
             (date, start_time, end_time, day_night, department_id, doctor_id, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id`,
            [
              shiftDate.toISOString().split('T')[0],
              startTime,
              endTime,
              dayNight || false,
              departmentId,
              doctorId,
              req.session.userId
            ]
          );
createdShifts.push(result.rows[0].id);
        }
      }
    }
    
    res.json({ 
      success: true, 
      shiftIds: createdShifts 
    });
    
  } catch (error) {
    console.error('Create shift error:', error);
    if (error.code === '23P01') { // Exclusion constraint violation
      res.status(409).json({ error: 'Shift overlaps with existing shift' });
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});
// Update shift (before it starts)
router.put('/:id', async (req, res) => {
  try {
    const shiftId = req.params.id;
    const updates = req.body;
    
    // Check if shift exists and hasn't started
    const shiftCheck = await db.query(
      `SELECT s.*, (s.date + s.start_time) as shift_start
       FROM shifts s
       WHERE s.id = $1 AND s.status = 'planned'`,
      [shiftId]
    );
    
    if (shiftCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Shift not found or cannot be modified' 
});
    }
    
    const shift = shiftCheck.rows[0];
    const shiftStart = new Date(shift.shift_start);
    
    // Don't allow modifications 1 hour before shift
    const oneHourBefore = new Date(shiftStart.getTime() - 60 * 60 * 1000);
    if (new Date() > oneHourBefore) {
      return res.status(403).json({ error: 'Cannot modify shift less than 1 hour before start' });
}
    
    // Build update query dynamically
    const updateFields = [];
    const updateValues = [];
    let paramCount = 1;
    
    const allowedFields = ['date', 'start_time', 'end_time', 'day_night', 'department_id', 'doctor_id'];
    
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        updateFields.push(`${key} = $${paramCount}`);
        updateValues.push(value);
        paramCount++;
      }
    }
    
    if (updateFields.length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }
    
    // Add shift ID and updated_at
    updateValues.push(shiftId);
    
    const query = `
      UPDATE shifts 
      SET ${updateFields.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $${paramCount}
      RETURNING *
    `;
    
    const result = await db.query(query, updateValues);
    
    res.json({ 
      success: true, 
      shift: result.rows[0] 
    });
    
  } catch (error) {
    console.error('Update shift error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Delete shift (before it starts)
router.delete('/:id', async (req, res) => {
try {
    const shiftId = req.params.id;
    
    // Check if shift exists and hasn't started
    const shiftCheck = await db.query(
      `SELECT s.*, (s.date + s.start_time) as shift_start
       FROM shifts s
       WHERE s.id = $1 AND s.status = 'planned'`,
      [shiftId]
    );
    
    if (shiftCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Shift not found or cannot be deleted' });
    }
    
    const shift = shiftCheck.rows[0];
    const shiftStart = new Date(shift.shift_start);
    
    // Don't allow deletion 1 hour before shift
    const oneHourBefore = new Date(shiftStart.getTime() - 60 * 60 * 1000);
    if (new Date() > oneHourBefore) {
      return res.status(403).json({ error: 'Cannot delete shift less than 1 hour before start' });
    }
    
    await db.query('DELETE FROM shifts WHERE id = $1', [shiftId]);
    
    res.json({ success: true });
    
  } catch (error) {
    console.error('Delete shift error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Get departments
router.get('/departments', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT id, name, code, description FROM departments ORDER BY name'
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Get departments error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Get doctors
router.get('/doctors', async (req, res) => {
try {
const result = await db.query(
`SELECT id, full_name, email, department 
FROM users 
WHERE role = 'doctor' AND is_active = true 
ORDER BY full_name`
);
res.json(result.rows);
} catch (error) {
console.error('Get doctors error:', error);
res.status(500).json({ error: 'Internal server error' });
}
});
module.exports = router;