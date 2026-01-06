const db = require('../config/db');

// Audit logging middleware
const auditLog = async (req, res, next) => {
const originalSend = res.send;
const originalJson = res.json;
// Store response data
let responseBody = null;
// Override res.send
res.send = function(body) {
responseBody = body;
originalSend.call(this, body);
};
// Override res.json
res.json = function(body) {
responseBody = body;
originalJson.call(this, body);
};
// After response is sent
res.on('finish', async () => {
try {
const shouldLog = 
req.method !== 'GET' && 
req.method !== 'OPTIONS' &&
!req.path.includes('/health') &&
res.statusCode < 400; // Log successful actions

      
      if (shouldLog && req.session.userId) {
        const actionType = getActionType(req.method, req.path);
        const recordId = getRecordId(req, responseBody);
        
        // Extract relevant data
        let oldValues = null;
        let newValues = null;
        
        if (req.method === 'PUT' || req.method === 'DELETE') {
          // For updates/deletions, we could fetch the old state
          // For simplicity, we'll log the request body
          if (Object.keys(req.body).length > 0) {
            newValues = req.body;
          }
        } else if (req.method === 'POST') {
          newValues = req.body;
        }
        
        // Log to database
        await db.query(
          `INSERT INTO audit_logs 
           (user_id, action_type, table_name, record_id, 
            old_values, new_values, ip_address, user_agent)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            req.session.userId,
            actionType,
            getTableName(req.path),
            recordId,
            oldValues ? JSON.stringify(oldValues) : null,
            newValues ? JSON.stringify(newValues) : null,
            req.ip,
            req.get('User-Agent')
          ]
        );
      }
    } catch (error) {
      console.error('Audit logging error:', error);
      // Don't fail the request if audit logging fails
    }
  });
  
  next();
};
// Helper functions
function getActionType(method, path) {
const basePath = path.split('/').pop();
switch (method) {
case 'POST':
if (path.includes('check')) return 'ATTENDANCE_CHECK';
if (path.includes('manual')) return 'MANUAL_OVERRIDE';
return 'CREATE';
case 'PUT':
return 'UPDATE';
case 'DELETE':
return 'DELETE';
case 'GET':
return 'VIEW';
default:
return 'OTHER';
}
}
function getTableName(path) {
if (path.includes('shifts')) return 'shifts';
if (path.includes('attendance')) return 'attendance';
if (path.includes('users')) return 'users';
if (path.includes('check')) return 'attendance';
return 'unknown';
}
function getRecordId(req, responseBody) {
// Try to get record ID from response
if (responseBody && typeof responseBody === 'object') {
if (responseBody.shiftId) return responseBody.shiftId;
if (responseBody.userId) return responseBody.userId;
if (responseBody.id) return responseBody.id;
}
// Try from URL params
const idFromParams = req.params.id;
if (idFromParams) return idFromParams;
// Try from body
if (req.body && req.body.id) return req.body.id;
return null;
}
module.exports = {
auditLog
};