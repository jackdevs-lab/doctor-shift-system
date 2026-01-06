const express = require('express');
const router = express.Router();
const db = require('../config/db');
// Check in/out via QR code
router.post('/check', async (req, res) => {
try {
const { departmentCode } = req.body;
if (!departmentCode) {
return res.status(400).json({ error: 'Department code is required' });
}
const userId = req.session.userId;
const now = new Date();
const currentDate = now.toISOString().split('T')[0];
const currentTime = now.toTimeString().split(' ')[0];
// Find current or upcoming shift for today
const shiftResult = await db.query(
`SELECT s.*, d.code as department_code
FROM shifts s
LEFT JOIN departments d ON s.department_id = d.id
WHERE s.doctor_id = $1 
       AND s.date = $2
       AND s.status IN ('planned', 'active')
       AND (
         (s.date + s.start_time <= $3::timestamp + INTERVAL '15 minutes')
         AND (s.date + s.end_time >= $3::timestamp - INTERVAL '15 minutes')
       )
       ORDER BY s.start_time
       LIMIT 1`,
      [userId, currentDate, now]
    );
    
    if (shiftResult.rows.length === 0) {
      return res.status(404).json({ 
        error: 'No active or upcoming shift found for current time' 
      });
    }
    
    const shift = shiftResult.rows[0];
    
    // Verify department matches
    if (shift.department_code !== departmentCode) {
      return res.status(400).json({ 
        error: `You are scheduled for ${shift.department_code}, not ${departmentCode}
` 
      });
    }
    
    // Check if attendance record exists
    const attendanceResult = await db.query(
      'SELECT * FROM attendance WHERE shift_id = $1',
      [shift.id]
    );
    
    let attendance = attendanceResult.rows[0];
    let isLate = false;
    let isEarlyOut = false;
    
    if (!attendance) {
      // First check-in
      const shiftStart = new Date(`${shift.date}T${shift.start_time}`);
      isLate = now > new Date(shiftStart.getTime() + 15 * 60 * 1000); // 15 min grace 
period
      
      // Update shift status to active
      await db.query(
        'UPDATE shifts SET status = \'active\', updated_at = CURRENT_TIMESTAMP WHERE id = $1',
        [shift.id]
      );
      
      // Create attendance record
      const newAttendance = await db.query(
        `INSERT INTO attendance 
         (shift_id, doctor_id, check_in, check_in_location, late_check_in)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [shift.id, userId, now, departmentCode, isLate]
      );
      
      attendance = newAttendance.rows[0];
      
      res.json({
        action: 'checked-in',
        shiftId: shift.id,
        timestamp: now.toISOString(),
        late: isLate,
        nextAction: 'check-out',
        message: isLate ? 'Late check-in recorded' : 'Successfully checked in'
      });
      
    } else if (attendance.check_in && !attendance.check_out) {
      // Check-out
      const shiftEnd = new Date(`${shift.date}T${shift.end_time}`);
      isEarlyOut = now < new Date(shiftEnd.getTime() - 15 * 60 * 1000); // 15 min before end
      
      // Update attendance with check-out
      await db.query(
        `UPDATE attendance 
         SET check_out = $1, check_out_location = $2, early_check_out = $3
         WHERE id = $4`,
        [now, departmentCode, isEarlyOut, attendance.id]
      );
      
      // Update shift status to completed
      await db.query(
        'UPDATE shifts SET status = \'completed\', updated_at = CURRENT_TIMESTAMP WHERE id = $1',
        [shift.id]
      );
      
      res.json({
        action: 'checked-out',
        shiftId: shift.id,
        timestamp: now.toISOString(),
        earlyOut: isEarlyOut,
        nextAction: 'check-in',
        message: isEarlyOut ? 'Early check-out recorded' : 'Successfully checked out'
      });
      
    } else {
      // Already checked in and out
      res.status(400).json({ 
        error: 'Already checked in and out for this shift' 
      });
    }
    
  } catch (error) {
    console.error('Check in/out error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Get current shift status for doctor
router.get('/current-status', async (req, res) => {
  try {
    const userId = req.session.userId;
    const now = new Date();
    const currentDate = now.toISOString().split('T')[0];
    
    // Find today's shifts
    const result = await db.query(
      `SELECT 
        s.*, 
        d.name as department_name,
        d.code as department_code,
        a.check_in,
        a.check_out,
        a.late_check_in,
        a.early_check_out
       FROM shifts s
       LEFT JOIN departments d ON s.department_id = d.id
       LEFT JOIN attendance a ON s.id = a.shift_id
       WHERE s.doctor_id = $1 
       AND s.date = $2
       ORDER BY s.start_time`,
      [userId, currentDate]
    );
    
    if (result.rows.length === 0) {
return res.json({ 
        hasShift: false,
        message: 'No shifts scheduled for today'
      });
    }
    
    // Find active or upcoming shift
    let currentShift = null;
    let nextShift = null;
    
    for (const shift of result.rows) {
      const shiftStart = new Date(`${shift.date}T${shift.start_time}`);
      const shiftEnd = new Date(`${shift.date}T${shift.end_time}`);
      
      if (now >= shiftStart && now <= shiftEnd && !shift.check_out) {
        currentShift = shift;
        break;
      } else if (now < shiftStart && !nextShift) {
        nextShift = shift;
      }
    }
    
    if (currentShift) {
      res.json({
        hasShift: true,
        current: true,
        shift: currentShift,
        action: currentShift.check_in ? 'check-out' : 'check-in',
        status: currentShift.status
      });
    } else if (nextShift) {
      const timeUntil = new Date(nextShift.date + 'T' + nextShift.start_time) - now;
      const hoursUntil = Math.floor(timeUntil / (1000 * 60 * 60));
      const minutesUntil = Math.floor((timeUntil % (1000 * 60 * 60)) / (1000 * 60));
      
      res.json({
        hasShift: true,
        current: false,
        shift: nextShift,
        nextIn: `${hoursUntil}h ${minutesUntil}m`,
        action: 'check-in',
        status: 'upcoming'
      });
    } else {
      res.json({
        hasShift: true,
        current: false,
allCompleted: true,
        message: 'All shifts completed for today'
      });
    }
    
  } catch (error) {
    console.error('Get current status error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Manual override (HR/Admin only)
router.post('/manual-override', async (req, res) => {
  try {
    const { shiftId, action, timestamp, reason } = req.body;
    
    if (!shiftId || !action || !timestamp || !reason) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    
    if (!['check-in', 'check-out', 'both'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action' });
    }
    
    // Get shift details
    const shiftResult = await db.query(
      `SELECT s.*, d.code as department_code
       FROM shifts s
       LEFT JOIN departments d ON s.department_id = d.id
       WHERE s.id = $1`,
      [shiftId]
    );
    
    if (shiftResult.rows.length === 0) {
      return res.status(404).json({ error: 'Shift not found' });
    }
    
    const shift = shiftResult.rows[0];
    const overrideTime = new Date(timestamp);
    
    // Check if attendance exists
    const attendanceResult = await db.query(
      'SELECT * FROM attendance WHERE shift_id = $1',
      [shiftId]
    );
    
    let attendanceId;
if (attendanceResult.rows.length === 0) {
      // Create new attendance record
      const newAttendance = await db.query(
        `INSERT INTO attendance 
         (shift_id, doctor_id, check_in, check_in_location, 
          manual_override, override_reason, override_by)
         VALUES ($1, $2, $3, $4, true, $5, $6)
         RETURNING id`,
        [
          shiftId,
          shift.doctor_id,
          action === 'check-in' || action === 'both' ? overrideTime : null,
          shift.department_code,
          reason,
          req.session.userId
        ]
      );
      
      attendanceId = newAttendance.rows[0].id;
      
      if (action === 'both') {
        await db.query(
          `UPDATE attendance 
           SET check_out = $1, check_out_location = $2
           WHERE id = $3`,
          [overrideTime, shift.department_code, attendanceId]
        );
      }
    } else {
      // Update existing record
      const attendance = attendanceResult.rows[0];
      attendanceId = attendance.id;
      
      if (action === 'check-in' || action === 'both') {
        await db.query(
          `UPDATE attendance 
           SET check_in = $1, check_in_location = $2,
               manual_override = true, override_reason = $3, override_by = $4
           WHERE id = $5`,
          [
            overrideTime,
            shift.department_code,
            reason,
            req.session.userId,
            attendanceId
          ]
);
      }
      
      if (action === 'check-out' || action === 'both') {
        await db.query(
          `UPDATE attendance 
           SET check_out = $1, check_out_location = $2,
               manual_override = true, override_reason = $3, override_by = $4
           WHERE id = $5`,
          [
            overrideTime,
            shift.department_code,
            reason,
            req.session.userId,
            attendanceId
          ]
        );
      }
    }
    
    // Update shift status
    let newStatus = shift.status;
    if (action === 'both' || (action === 'check-out' && attendanceResult.rows[0]?.check_in)) {
      newStatus = 'completed';
    } else if (action === 'check-in') {
      newStatus = 'active';
    }
    
    await db.query(
      'UPDATE shifts SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [newStatus, shiftId]
    );
    
    res.json({
      success: true,
      message: 'Manual override recorded',
      attendanceId,
      newStatus
    });
    
  } catch (error) {
    console.error('Manual override error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});
module.exports = router;
