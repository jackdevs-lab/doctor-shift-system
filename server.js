require('dotenv').config();
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const compression = require('compression');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const path = require('path');
// Import routes
const authRoutes = require('./routes/auth');
const shiftRoutes = require('./routes/shifts');
const attendanceRoutes = require('./routes/attendance');
const adminRoutes = require('./routes/admin');
// Import middleware
const { authenticate, checkRole } = require('./middleware/auth');
const { auditLog } = require('./middleware/audit');
// Initialize Express
const app = express();
const PORT = process.env.PORT || 3000;
// Security middleware
app.use(helmet({
contentSecurityPolicy: {
directives: {
defaultSrc: ["'self'"],
styleSrc: ["'self'", "'unsafe-inline'", "https://unpkg.com"],
scriptSrc: ["'self'", "https://unpkg.com", "'unsafe-inline'", "'unsafe-eval'"],
imgSrc: ["'self'", "data:", "https:"],
connectSrc: ["'self'", "ws://localhost:*", "wss://*"],
fontSrc: ["'self'", "https://fonts.gstatic.com"],
manifestSrc: ["'self'"]
},
crossOriginEmbedderPolicy: false}}));
app.use(compression());
app.use(cors({
origin: process.env.NODE_ENV === 'production' ? process.env.APP_URL : true,
credentials: true
}));
// Rate limiting
const limiter = rateLimit({
windowMs: 15 * 60 * 1000, // 15 minutes
max: 100, // limit each IP to 100 requests per windowMs
message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);
// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());
// Session configuration
const sessionConfig = {
secret: process.env.SESSION_SECRET || 'your-secret-key-change-in-production',
resave: false,
saveUninitialized: false,
cookie: {
secure: process.env.NODE_ENV === 'production',
httpOnly: true,
maxAge: 24 * 60 * 60 * 1000, // 24 hours
sameSite: 'strict'
}
};
if (process.env.NODE_ENV === 'production') {
app.set('trust proxy', 1);
}
app.use(session(sessionConfig));
// Database connection check
const db = require('./config/db');
db.connect()
.then(() => console.log('Database connected successfully'))
.catch(err => {
console.error('Database connection error:', err);
process.exit(1);
});
// Static files
app.use(express.static(path.join(__dirname, 'public'), {
maxAge: '1d',
setHeaders: (res, filepath) => {
if (filepath.endsWith('.html')) {
res.setHeader('Cache-Control', 'no-cache');
}
}
}));
// API Routes with audit logging
app.use('/api/auth', authRoutes);
app.use('/api/shifts', authenticate, auditLog, shiftRoutes);
app.use('/api/attendance', authenticate, auditLog, attendanceRoutes);
app.use('/api/admin', authenticate, checkRole(['admin', 'hr']), auditLog, adminRoutes);
// Service Worker - must be served from root
app.get('/sw.js', (req, res) => {
res.sendFile(path.join(__dirname, 'public/sw.js'), {
headers: {
'Content-Type': 'application/javascript',
'Service-Worker-Allowed': '/'
}
});
});
// Manifest
app.get('/manifest.json', (req, res) => {
res.sendFile(path.join(__dirname, 'public/manifest.json'));
});
// HTML routes with role-based redirection
app.get('/', (req, res) => {
if (req.session.userId) {
const role = req.session.role;
if (role === 'doctor') {
res.redirect('/doctor/index.html');
} else if (role === 'admin' || role === 'hr') {
res.redirect('/hr/index.html');
} else {
res.sendFile(path.join(__dirname, 'public/login.html'));
}
} else {
res.sendFile(path.join(__dirname, 'public/login.html'));
}
});
// API Health check
app.get('/api/health', (req, res) => {
res.json({
status: 'ok',
timestamp: new Date().toISOString(),
uptime: process.uptime()
});
});
// Error handling middleware
app.use((err, req, res, next) => {
console.error('Error:', err.stack);
res.status(err.status || 500).json({
error: process.env.NODE_ENV === 'production' ? 'An error occurred' : err.message
});
});
// 404 handler
app.use('*', (req, res) => {
if (req.accepts('html')) {
res.status(404).sendFile(path.join(__dirname, 'public/login.html'));
} else if (req.accepts('json')) {
res.status(404).json({ error: 'Not found' });
} else {
res.status(404).send('Not found');
}
});
// Start server
app.listen(PORT, () => {
console.log(`Server running on port ${PORT}`);
console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
// Start background job for checking missed shifts
setInterval(async () => {
try {
const result = await db.query('SELECT check_missed_shifts()');
console.log('Missed shift check completed:', new Date().toISOString());
}catch (error) {
console.error('Error checking missed shifts:', error);
}
}, 5 * 60 * 1000); // Every 5 minutes
});
module.exports = app;