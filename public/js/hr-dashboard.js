class HRDashboard {
constructor() {
this.shifts = [];
this.doctors = [];
this.departments = [];
this.selectedDate = new Date().toISOString().split('T')[0];
this.init();
  }

  async init() {
    await this.loadInitialData();
    this.setupEventListeners();
    this.setupDatePicker();
    this.startAutoRefresh();
  }
  async loadInitialData() {
    try {
      // Load shifts for today
      await this.loadShifts(this.selectedDate);
      
      // Load doctors and departments
      await Promise.all([
        this.loadDoctors(),
        this.loadDepartments()
      ]);
      
      this.updateDashboard();
      
    } catch (error) {
      console.error('Failed to load initial data:', error);
      app.showNotification('Failed to load data. Please check your connection.', 'danger');
    }
  }
  async loadShifts(date) {
    try {
      const response = await app.apiFetch(`/shifts/all?date=${date}`);
      const data = await response.json();
      this.shifts = data;
      return data;
    } catch (error) {
      console.error('Failed to load shifts:', error);
      throw error;
    }
  }
  async loadDoctors() {
    try {
      const response = await app.apiFetch('/shifts/doctors');
      const data = await response.json();
      this.doctors = data;
      return data;
    } catch (error) {
      console.error('Failed to load doctors:', error);
      throw error;
    }
  }
  async loadDepartments() {
    try {
      const response = await app.apiFetch('/shifts/departments');
      const data = await response.json();
      this.departments = data;
      return data;
    } catch (error) {
      console.error('Failed to load departments:', error);
      throw error;
    }
  }
  updateDashboard() {
    this.updateShiftSummary();
    this.updateShiftGrid();
    this.updateAlerts();
  }
  updateShiftSummary() {
    const container = document.getElementById('shift-summary');
    if (!container) return;
    const total = this.shifts.length;
    const completed = this.shifts.filter(s => s.status === 'completed').length;
    const active = this.shifts.filter(s => s.status === 'active').length;
    const missed = this.shifts.filter(s => s.status === 'missed').length;
    const planned = this.shifts.filter(s => s.status === 'planned').length;
    container.innerHTML = `
      <div class="dashboard-grid">
        <div class="card">
          <div class="card-body text-center">
            <h3 class="text-primary">${total}</h3>
            <p class="text-secondary">Total Shifts</p>
          </div>
        </div>
        
        <div class="card">
          <div class="card-body text-center">
            <h3 class="text-success">${completed}</h3>
            <p class="text-secondary">Completed</p>
          </div>
        </div>

        <div class="card">
          <div class="card-body text-center">
            <h3 class="text-info">${active}</h3>
            <p class="text-secondary">Active Now</p>
          </div>
        </div>
        
        <div class="card">
          <div class="card-body text-center">
            <h3 class="text-danger">${missed}</h3>
            <p class="text-secondary">Missed</p>
          </div>
        </div>
        
        <div class="card">
          <div class="card-body text-center">
            <h3 class="text-warning">${planned}</h3>
            <p class="text-secondary">Planned</p>
          </div>
        </div>
      </div>
    `;
  }
  updateShiftGrid() {
    const container = document.getElementById('shift-grid');
    if (!container) return;
    if (this.shifts.length === 0) {
      container.innerHTML = `
        <div class="card">
          <div class="card-body text-center">
            <h3 class="text-secondary">No shifts scheduled for ${app.formatDate(this.
selectedDate)}</h3>
            <button onclick="hrDashboard.openCreateShiftModal()" class="btn btn-prima
ry mt-3">
              Create First Shift
            </button>
          </div>
        </div>
      `;
      return;
    }
    // Group shifts by department
    const shiftsByDept = {};
    this.shifts.forEach(shift => {
      const dept = shift.department_name || 'Unassigned';
      if (!shiftsByDept[dept]) {
        shiftsByDept[dept] = [];
      }
      shiftsByDept[dept].push(shift);
    });
    let html = '<div class="d-flex flex-column gap-3">';
    
    for (const [department, deptShifts] of Object.entries(shiftsByDept)) {
      html += `
        <div class="card">
          <div class="card-header">
            <h3>${department}</h3>
          </div>
          <div class="card-body">
            <div class="table-responsive">
              <table class="table">
                <thead>
                  <tr>
                    <th>Doctor</th>
                    <th>Time</th>
                    <th>Status</th>
                    <th>Attendance</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
      `;
      
      deptShifts.forEach(shift => {
        const statusClass = `status-${shift.status}`;
        const attendance = this.getAttendanceInfo(shift);
        
        html += `
          <tr>
            <td>
              <strong>${shift.doctor_name}</strong><br>
              <small class="text-secondary">${shift.day_night ? 'Night' : 'Day'} Shif
t</small>
            </td>
            <td>
              ${app.formatTime(shift.start_time)} - ${app.formatTime(shift.end_time)}
<br>
              <small class="text-secondary">${this.calculateShiftDuration(shift)}h</s
mall>

            </td>
            <td><span class="status-badge ${statusClass}">${shift.status.toUpperCase
()}</span></td>
            <td>${attendance}</td>
            <td>
              <div class="d-flex gap-1">
                ${this.canEditShift(shift) ? `
                  <button onclick="hrDashboard.editShift('${shift.id}')" 
                          class="btn btn-sm btn-outline">
                    Edit
                  </button>
                ` : ''}
                
                ${this.canOverrideShift(shift) ? `
                  <button onclick="hrDashboard.manualOverride('${shift.id}')" 
                          class="btn btn-sm btn-warning">
                    Override
                  </button>
                ` : ''}
                
                <button onclick="hrDashboard.viewShiftDetails('${shift.id}')" 
                        class="btn btn-sm btn-outline">
                  Details
                </button>
              </div>
            </td>
          </tr>
        `;
      });
      
      html += `
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }
    
    html += '</div>';
    container.innerHTML = html;
  }
  getAttendanceInfo(shift) {
    if (shift.check_in && shift.check_out) {
      return `
        <div>
          <small>IN: ${app.formatDateTime(shift.check_in)}</small><br>
          <small>OUT: ${app.formatDateTime(shift.check_out)}</small>
          ${shift.late_check_in ? '<br><small class="text-warning">Late</small>' : 
''}
          ${shift.early_check_out ? '<br><small class="text-warning">Early</small>' : 
''}
        </div>
      `;
    } else if (shift.check_in) {
      return `
        <div>
          <small>IN: ${app.formatDateTime(shift.check_in)}</small>
          ${shift.late_check_in ? '<br><small class="text-warning">Late</small>' : 
''}
        </div>
      `;
    } else if (shift.status === 'missed') {
      return '<span class="text-danger">MISSED</span>';
    } else {
      return '<span class="text-secondary">Pending</span>';
    }
  }
  updateAlerts() {
    const container = document.getElementById('alerts-container');
    if (!container) return;
    const alerts = [];
    
    // Check for missed shifts
    const missedShifts = this.shifts.filter(s => s.status === 'missed');
    if (missedShifts.length > 0) {
      alerts.push({
        type: 'danger',
        message: `${missedShifts.length} missed shift${missedShifts.length > 1 ? 's' 
: ''} today`,
        action: 'View'
      });
    }
    
    // Check for shifts starting soon (within 1 hour)
    const now = new Date();
    const upcomingShifts = this.shifts.filter(shift => {
      if (shift.status !== 'planned') return false;
      const shiftStart = new Date(`${shift.date}T${shift.start_time}`);
      const timeUntil = shiftStart - now;
      return timeUntil > 0 && timeUntil <= 60 * 60 * 1000; // Within 1 hour

    });
    
    if (upcomingShifts.length > 0) {
      alerts.push({
        type: 'warning',
        message: `${upcomingShifts.length} shift${upcomingShifts.length > 1 ? 's' : 
''} starting soon`,
        action: 'Notify'
      });
    }
    
    // Check for late check-ins
    const lateCheckins = this.shifts.filter(s => s.late_check_in);
    if (lateCheckins.length > 0) {
      alerts.push({
        type: 'info',
        message: `${lateCheckins.length} late check-in${lateCheckins.length > 1 ? 's' 
: ''}`,
        action: 'Review'
      });
    }
    if (alerts.length === 0) {
      container.innerHTML = '<p class="text-center text-secondary">No alerts</p>';
      return;
    }
    let html = '<div class="d-flex flex-column gap-2">';
    alerts.forEach(alert => {
      html += `
        <div class="card">
          <div class="card-body d-flex align-center justify-between">
            <div>
              <span class="status-badge bg-${alert.type}">ALERT</span>
              <span class="ml-2">${alert.message}</span>
            </div>
            <button class="btn btn-sm btn-${alert.type}">${alert.action}</button>
          </div>
        </div>
      `;
    });
    html += '</div>';
    container.innerHTML = html;
  }
  calculateShiftDuration(shift) {
    const start = new Date(`${shift.date}T${shift.start_time}`);

    const end = new Date(`${shift.date}T${shift.end_time}`);
    const diff = end - start;
    return Math.round((diff / (1000 * 60 * 60)) * 10) / 10;
  }
  canEditShift(shift) {
    if (shift.status !== 'planned') return false;
    const shiftStart = new Date(`${shift.date}T${shift.start_time}`);
    const oneHourBefore = new Date(shiftStart.getTime() - 60 * 60 * 1000);
    return new Date() < oneHourBefore;
  }
  canOverrideShift(shift) {
    return shift.status === 'missed' || 
           (shift.status === 'active' && !shift.check_in) ||
           (shift.status === 'completed' && (!shift.check_in || !shift.check_out));
  }
  setupEventListeners() {
    // Date picker
    const datePicker = document.getElementById('date-picker');
    if (datePicker) {
      datePicker.addEventListener('change', (e) => {
        this.selectedDate = e.target.value;
        this.loadShifts(this.selectedDate).then(() => {
          this.updateDashboard();
        });
      });
    }
    // Create shift button
    const createShiftBtn = document.getElementById('create-shift-btn');
    if (createShiftBtn) {
      createShiftBtn.addEventListener('click', () => this.openCreateShiftModal());
    }
    // Refresh button
    const refreshBtn = document.getElementById('refresh-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => this.loadInitialData());
    }
    // Export button
    const exportBtn = document.getElementById('export-btn');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => this.exportShifts());
    }

  }
  setupDatePicker() {
    const datePicker = document.getElementById('date-picker');
    if (datePicker) {
      datePicker.value = this.selectedDate;
      datePicker.min = new Date().toISOString().split('T')[0];
      datePicker.max = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().
split('T')[0];
    }
  }
  openCreateShiftModal() {
    // Create modal for shift creation
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
      <div class="modal-content" style="max-width: 600px;">
        <div class="modal-header">
          <h2>Create New Shift</h2>
          <button onclick="this.closest('.modal').remove()" class="btn btn-sm">×</but
ton>
        </div>
        <div class="modal-body">
          <form id="create-shift-form">
            <div class="form-group">
              <label class="form-label">Date</label>
              <input type="date" name="date" class="form-control" required 
                     min="${new Date().toISOString().split('T')[0]}">
            </div>
            
            <div class="d-flex gap-2">
              <div class="form-group flex-1">
                <label class="form-label">Start Time</label>
                <input type="time" name="startTime" class="form-control" required>
              </div>
              <div class="form-group flex-1">
                <label class="form-label">End Time</label>
                <input type="time" name="endTime" class="form-control" required>
              </div>
            </div>
            
            <div class="form-group">
              <label class="form-label">Department</label>
              <select name="departmentId" class="form-control" required>
                <option value="">Select department</option>
                ${this.departments.map(dept => 
`<option value="${dept.id}">${dept.name} (${dept.code})</option>`
).join('')}
</select>
</div>
<div class="form-group">
<label class="form-label">Doctor</label>
<select name="doctorId" class="form-control" required>
<option value="">Select doctor</option>
${this.doctors.map(doctor => 
`<option value="${doctor.id}">${doctor.full_name} (${doctor.department || 'No dept'})</option>`
).join('')}
</select>
</div>
<div class="form-check mb-3">
<input type="checkbox" name="dayNight" id="dayNight" class="form-check
input">
<label for="dayNight" class="form-check-label">Night Shift</label>
</div>
<div class="form-check mb-3">
<input type="checkbox" name="isRecurring" id="isRecurring" class="form
check-input">
l>
<label for="isRecurring" class="form-check-label">Recurring Shift</labe
</div>
<div id="recurring-options" style="display: none;">
<div class="form-group">
<label class="form-label">Repeat on days:</label>
<div class="d-flex gap-2">
${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, idx) => `
<label class="form-check">
<input type="checkbox" name="recurringDays" value="${idx}" clas
s="form-check-input">
<span class="form-check-label">${day}</span>
</label>
`).join('')}
</div>
</div>
<div class="form-group">
<label class="form-label">Repeat for (weeks)</label>
<input type="number" name="recurringWeeks" class="form-control" min
="1" max="12" value="4">
              </div>
            </div>
            
            <div class="modal-footer">
              <button type="button" onclick="this.closest('.modal').remove()" 
                      class="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" class="btn btn-primary">
                Create Shift
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    
    document.body.appendChild(modal);
    
    // Show/hide recurring options
    const recurringCheckbox = modal.querySelector('#isRecurring');
    const recurringOptions = modal.querySelector('#recurring-options');
    recurringCheckbox.addEventListener('change', (e) => {
      recurringOptions.style.display = e.target.checked ? 'block' : 'none';
    });
    
    // Handle form submission
    const form = modal.querySelector('#create-shift-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      
      const formData = new FormData(form);
      const data = {
        date: formData.get('date'),
        startTime: formData.get('startTime'),
        endTime: formData.get('endTime'),
        dayNight: formData.get('dayNight') === 'on',
        departmentId: formData.get('departmentId'),
        doctorId: formData.get('doctorId'),
        isRecurring: formData.get('isRecurring') === 'on'
      };
      
      if (data.isRecurring) {
        data.recurringDays = Array.from(formData.getAll('recurringDays')).map(Number);
        data.recurringWeeks = parseInt(formData.get('recurringWeeks'));

      }
      
      try {
        const response = await app.apiFetch('/shifts', {
          method: 'POST',
          body: JSON.stringify(data)
        });
        
        if (response.ok) {
          app.showNotification('Shift created successfully', 'success');
          modal.remove();
          await this.loadInitialData();
        } else {
          const error = await response.json();
          app.showNotification(error.error || 'Failed to create shift', 'danger');
        }
      } catch (error) {
        app.showNotification('Failed to create shift. Please try again.', 'danger');
      }
    });
    
    // Add modal styles
    const style = document.createElement('style');
    style.textContent = `
      .modal {
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0,0,0,0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 1000;
      }
      .modal-content {
        background: white;
        border-radius: 8px;
        max-height: 90vh;
        overflow-y: auto;
      }
      .modal-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 1rem;
        border-bottom: 1px solid #e2e8f0;
      }
      .modal-body {
        padding: 1rem;
      }
      .modal-footer {
        padding: 1rem;
        border-top: 1px solid #e2e8f0;
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;
      }
    `;
    document.head.appendChild(style);
  }
  editShift(shiftId) {
    app.showNotification('Edit shift feature coming soon', 'info');
  }
  manualOverride(shiftId) {
    app.showNotification('Manual override feature coming soon', 'info');
  }
  viewShiftDetails(shiftId) {
    // Could open a modal with detailed shift info
    const shift = this.shifts.find(s => s.id === shiftId);
    if (shift) {
      const details = `
        Doctor: ${shift.doctor_name}
        Department: ${shift.department_name}
        Date: ${app.formatDate(shift.date)}
        Time: ${app.formatTime(shift.start_time)} - ${app.formatTime(shift.end_time)}
        Status: ${shift.status}
        ${shift.check_in ? `Check-in: ${app.formatDateTime(shift.check_in)}` : ''}
        ${shift.check_out ? `Check-out: ${app.formatDateTime(shift.check_out)}` : ''}
      `;
      alert(details);
    }
  }
  async exportShifts() {
    try {
      const today = new Date().toISOString().split('T')[0];
      const startDate = prompt('Start date (YYYY-MM-DD):', today);
      const endDate = prompt('End date (YYYY-MM-DD):', today);
      
if (startDate && endDate) {
const response = await fetch(`/api/admin/export-csv?startDate=${startDate}&en
dDate=${endDate}`);
const blob = await response.blob();
const url = window.URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = `shifts-${startDate}-to-${endDate}.csv`;
document.body.appendChild(a);
a.click();
document.body.removeChild(a);
window.URL.revokeObjectURL(url);
}
} catch (error) {
app.showNotification('Failed to export shifts', 'danger');
}
}
startAutoRefresh() {
// Refresh every 2 minutes
setInterval(() => {
this.loadShifts(this.selectedDate).then(() => {
this.updateDashboard();
});
}, 2 * 60 * 1000);
}
}
// Initialize dashboard when page loads
document.addEventListener('DOMContentLoaded', () => {
if (window.location.pathname.includes('hr/index.html')) {
window.hrDashboard = new HRDashboard();
}
});