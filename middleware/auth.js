// Authentication middleware
const authenticate = (req, res, next) => {
if (req.session.userId && req.session.role) {
// Refresh session expiry
req.session.touch();
next();
} else {
res.status(401).json({ error: 'Not authenticated' });
}
};
// Role-based access control
const checkRole = (allowedRoles) => {
return (req, res, next) => {
if (!req.session.role) {
return res.status(401).json({ error: 'Not authenticated' });
}
if (allowedRoles.includes(req.session.role)) {
next();
} else {
res.status(403).json({ error: 'Insufficient permissions' });
}
};
};
// Doctor-only middleware
const doctorOnly = (req, res, next) => {
if (req.session.role === 'doctor') {
next();
} else {
res.status(403).json({ error: 'Access restricted to doctors' });
}
};
// Admin/HR middleware
const adminOrHR = (req, res, next) => {
if (req.session.role === 'admin' || req.session.role === 'hr') {
next();

} else {
res.status(403).json({ error: 'Access restricted to administrators' });
}
};
module.exports = {
authenticate,
checkRole,
doctorOnly,
adminOrHR
};