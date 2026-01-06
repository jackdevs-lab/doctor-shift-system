 const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const db = require('../config/db');
// Login
router.post('/login', async (req, res) => {
try {
const { email, password } = req.body;
if (!email || !password) {
 return res.status(400).json({ error: 'Email and password are required' });
    }
    // Find user
    const userResult = await db.query(
      'SELECT id, email, password_hash, full_name, role, department, is_active FROM users WHERE email = $1',
      [email.toLowerCase()]
    );
    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const user = userResult.rows[0];
    // Check if user is active
    if (!user.is_active) {
      return res.status(403).json({ error: 'Account is deactivated' });
    }
    // Verify password
    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    // Set session
    req.session.userId = user.id;
    req.session.role = user.role;
    req.session.email = user.email;
    req.session.fullName = user.full_name;
    // Update last login (optional - you can add this field to users table)
    await db.query(
      'UPDATE users SET updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );
    res.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        department: user.department
}
});
} catch (error) {
console.error('Login error:', error);
res.status(500).json({ error: 'Internal server error' });
}
});
// Logout
router.post('/logout', (req, res) => {
req.session.destroy((err) => {
if (err) {
return res.status(500).json({ error: 'Could not log out' });
}
res.clearCookie('connect.sid');
res.json({ success: true });
});
});
// Check session
router.get('/session', (req, res) => {
if (req.session.userId) {
res.json({
loggedIn: true,
user: {
id: req.session.userId,
email: req.session.email,
fullName: req.session.fullName,
role: req.session.role
}
});
} else {
res.json({ loggedIn: false });
}
});
// Change password
router.post('/change-password', async (req, res) => {
if (!req.session.userId) {
return res.status(401).json({ error: 'Not authenticated' });
}
try {
const { currentPassword, newPassword } = req.body;
if (!currentPassword || !newPassword) {
return res.status(400).json({ error: 'Both passwords are required' });
}
if (newPassword.length < 8) {
return res.status(400).json({ error: 'New password must be at least 8 characters' });
}
// Get current password hash
const userResult = await db.query(
'SELECT password_hash FROM users WHERE id = $1',
[req.session.userId]
);
if (userResult.rows.length === 0) {
return res.status(404).json({ error: 'User not found' });
}
// Verify current password
const isValid = await bcrypt.compare(currentPassword, userResult.rows[0].password_hash);
if (!isValid) {
return res.status(401).json({ error: 'Current password is incorrect' });
}
// Hash new password
const saltRounds = 10;
const newHash = await bcrypt.hash(newPassword, saltRounds);
// Update password
await db.query(
'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
[newHash, req.session.userId]
);
res.json({ success: true });
} catch (error) {
console.error('Change password error:', error);
res.status(500).json({ error: 'Internal server error' });
}
});
module.exports = router;