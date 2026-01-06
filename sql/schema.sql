CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE TABLE users (
id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
email VARCHAR(255) UNIQUE NOT NULL,
password_hash VARCHAR(255) NOT NULL,
full_name VARCHAR(255) NOT NULL,
role VARCHAR(50) NOT NULL CHECK (role IN ('doctor', 'admin', 'hr')),
department VARCHAR(100),
is_active BOOLEAN DEFAULT true,
created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE departments (
id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
name VARCHAR(255) NOT NULL,
code VARCHAR(50) UNIQUE NOT NULL, 
description TEXT,
created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE shifts (
id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
date DATE NOT NULL,
start_time TIME NOT NULL,
end_time TIME NOT NULL,
day_night BOOLEAN DEFAULT false, 
department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
doctor_id UUID REFERENCES users(id) ON DELETE CASCADE,
status VARCHAR(50) NOT NULL CHECK (status IN ('planned', 'active', 'completed', 
'missed', 'exception')) DEFAULT 'planned',
created_by UUID REFERENCES users(id),
created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
EXCLUDE USING gist (
doctor_id WITH =,
tstzrange(
(date + start_time) AT TIME ZONE 'UTC',
(date + end_time) AT TIME ZONE 'UTC',
'[]'
) WITH &&
)
);
CREATE TABLE attendance (
id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
shift_id UUID REFERENCES shifts(id) ON DELETE CASCADE,
doctor_id UUID REFERENCES users(id) ON DELETE CASCADE,
check_in TIMESTAMP WITH TIME ZONE,
check_out TIMESTAMP WITH TIME ZONE,
check_in_location VARCHAR(100), 
check_out_location VARCHAR(100),
late_check_in BOOLEAN DEFAULT false,
early_check_out BOOLEAN DEFAULT false,
manual_override BOOLEAN DEFAULT false,
override_reason TEXT,
override_by UUID REFERENCES users(id),
created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE audit_logs (
id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
user_id UUID REFERENCES users(id) ON DELETE SET NULL,
action_type VARCHAR(100) NOT NULL,
table_name VARCHAR(100),
record_id UUID,
old_values JSONB,
new_values JSONB,
ip_address INET,
user_agent TEXT,
timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE push_subscriptions (
id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
user_id UUID REFERENCES users(id) ON DELETE CASCADE,
endpoint TEXT NOT NULL,
p256dh_key TEXT NOT NULL,
auth_key TEXT NOT NULL,
created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
UNIQUE(user_id, endpoint)
);
CREATE TABLE recurring_shifts (
id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
doctor_id UUID REFERENCES users(id) ON DELETE CASCADE,
department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
day_of_week INTEGER CHECK (day_of_week BETWEEN 0 AND 6),
start_time TIME NOT NULL,
end_time TIME NOT NULL,
day_night BOOLEAN DEFAULT false,
is_active BOOLEAN DEFAULT true,
created_by UUID REFERENCES users(id),
created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_shifts_date ON shifts(date);
CREATE INDEX idx_shifts_doctor_status ON shifts(doctor_id, status);
CREATE INDEX idx_shifts_department_date ON shifts(department_id, date);
CREATE INDEX idx_attendance_shift_id ON attendance(shift_id);
CREATE INDEX idx_attendance_doctor_date ON attendance(doctor_id, DATE(check_in));
CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_timestamp ON audit_logs(timestamp DESC);
CREATE INDEX idx_users_role ON users(role);
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
NEW.updated_at = CURRENT_TIMESTAMP;
RETURN NEW;
END;
$$ language 'plpgsql';
CREATE TRIGGER update_shifts_updated_at 
BEFORE UPDATE ON shifts 
FOR EACH ROW 
EXECUTE FUNCTION update_updated_at_column();
CREATE OR REPLACE FUNCTION check_missed_shifts()
RETURNS void AS $$
BEGIN
UPDATE shifts 
SET status = 'missed'
WHERE status = 'planned'
AND (date + start_time) < (CURRENT_TIMESTAMP - INTERVAL '15 minutes')
AND (date + start_time) > (CURRENT_TIMESTAMP - INTERVAL '24 hours');
END;
$$ language 'plpgsql';
INSERT INTO users (email, password_hash, full_name, role) 
VALUES ('admin@hospital.local', '$2b$10$K7VY.YourInitialHashHere', 'System Administrator', 'admin');-- Insert some default departments
INSERT INTO departments (name, code) VALUES
('Emergency Room', 'ER-1'),
('General Ward A', 'WARD-A'),
('General Ward B', 'WARD-B'),
('ICU', 'ICU-1'),
('Pediatrics', 'PED-1'),
('Surgery', 'SUR-1');