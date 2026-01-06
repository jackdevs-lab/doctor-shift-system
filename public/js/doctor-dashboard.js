class DoctorDashboard {
constructor() {
this.currentShifts = [];
this.upcomingShifts = [];
this.init();
}
async init() {
await this.loadDashboardData();
this.setupEventListeners();
this.startAutoRefresh();
}
async loadDashboardData() {
try {
// Load current status
const statusResponse = await app.apiFetch('/attendance/current-status');
const statusData = await statusResponse.json();
this.updateCurrentStatus(statusData);
// Load today's shifts
const today = new Date().toISOString().split('T')[0];
const shiftsResponse = await app.apiFetch(`/shifts/my-shifts?startDate=${today}
&endDate=${today}`);
      const shiftsData = await shiftsResponse.json();
      this.updateTodayShifts(shiftsData);
      // Load upcoming shifts (next 7 days)
      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 7);
      const upcomingResponse = await app.apiFetch(
        `/shifts/my-shifts?startDate=${today}&endDate=${nextWeek.toISOString().split
('T')[0]}`
      );
      const upcomingData = await upcomingResponse.json();
      this.updateUpcomingShifts(upcomingData);
    } catch (error) {
      console.error('Failed to load dashboard data:', error);
      app.showNotification('Failed to load data. Please check your connection.', 'danger');
    }
  }
  updateCurrentStatus(data) {
    const container = document.getElementById('current-status');
    if (!container) return;
    if (!data.hasShift) {
      container.innerHTML = `
        <div class="card">
          <div class="card-body text-center">
            <h3 class="text-secondary">No shifts scheduled for today</h3>
            <p>Enjoy your day off!</p>
          </div>
        </div>
      `;
      return;
    }
    if (data.current) {
      const shift = data.shift;
      const isCheckedIn = !!shift.check_in;
      const action = isCheckedIn ? 'check-out' : 'check-in';
      
      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="d-flex align-center justify-between">
              <span>Current Shift</span>
              <span class="status-badge status-${shift.status}">${shift.status.toUpperCase()}</span>
            </h2>
          </div>
          <div class="card-body">
            <div class="mb-3">
              <h3>${shift.department_name}</h3>
              <p class="text-secondary">${app.formatDate(shift.date)}</p>
            </div>
            
            <div class="d-flex justify-between mb-3">
              <div>
                <small class="text-secondary">Start</small>
                <p class="font-bold">${app.formatTime(shift.start_time)}</p>
              </div>
              <div>
                <small class="text-secondary">End</small>
                <p class="font-bold">${app.formatTime(shift.end_time)}</p>
              </div>
              <div>
                <small class="text-secondary">Duration</small>
                <p class="font-bold">${this.calculateShiftDuration(shift)}h</p>
              </div>
            </div>
            
            ${isCheckedIn ? `
              <div class="mb-3">
                <p><strong>Checked in:</strong> ${app.formatDateTime(shift.check_in)}</p>
                ${shift.late_check_in ? '<p class="text-warning">⚠ Late check-in recorded</p>' : ''}
              </div>
            ` : ''}
            
            <div class="d-flex gap-2">
              <button onclick="doctorDashboard.startCheckInOut()" 
                      class="btn btn-${isCheckedIn ? 'warning' : 'success'} btn-lg btn-block">
                ${isCheckedIn ? 'Check Out' : 'Check In Now'}
              </button>
              <button onclick="doctorDashboard.viewShiftDetails('${shift.id}')" 
                      class="btn btn-outline">
                Details
              </button>
            </div>
          </div>
        </div>
      `;
} else {
const shift = data.shift;
container.innerHTML = `
<div class="card">
<div class="card-header">
<h2>Next Shift</h2>
</div>
<div class="card-body">
<h3 class="mb-2">${shift.department_name}</h3>
<p class="mb-2"><strong>Date:</strong> ${app.formatDate(shift.date)}</p>
<p class="mb-2"><strong>Time:</strong> ${app.formatTime(shift.start_time)} - ${app.formatTime(shift.end_time)}</p>
<p class="mb-3"><strong>Starts in:</strong> ${data.nextIn}</p>
<div class="d-flex gap-2">
<button onclick="doctorDashboard.viewShiftDetails('${shift.id}')" 
class="btn btn-primary">
View Details
</button>
<button onclick="doctorDashboard.setReminder('${shift.id}')" 
class="btn btn-outline">
Set Reminder
</button>
</div>
</div>
</div>
`;
}
}
updateTodayShifts(shifts) {
const container = document.getElementById('today-shifts');
if (!container) return;
if (shifts.length === 0) {
container.innerHTML = '<p class="text-center text-secondary">No shifts for today</p>';
return;
}
let html = '<div class="d-flex flex-column gap-2">';
shifts.forEach(shift => {
const statusClass = `status-${shift.status}`;
const duration = this.calculateShiftDuration(shift);
html += `

        <div class="card">
          <div class="card-body">
            <div class="d-flex align-center justify-between mb-2">
              <h4>${shift.department_name}</h4>
              <span class="status-badge ${statusClass}">${shift.status.toUpperCase()}
</span>
            </div>
            
            <div class="d-flex justify-between mb-2">
              <div>
                <small class="text-secondary">Time</small>
                <p>${app.formatTime(shift.start_time)} - ${app.formatTime(shift.end_time)}</p>
              </div>
              <div>
                <small class="text-secondary">Duration</small>
                <p>${duration}h</p>
              </div>
              <div>
                <small class="text-secondary">Type</small>
                <p>${shift.day_night ? 'Night' : 'Day'}</p>
              </div>
            </div>
            
            ${shift.check_in ? `
              <div class="mb-2">
                <p><small class="text-secondary">Check in:</small> ${app.formatDateTime(shift.check_in)}</p>
                ${shift.check_out ? `
                  <p><small class="text-secondary">Check out:</small> ${app.formatDateTime(shift.check_out)}</p>
                ` : ''}
              </div>
            ` : ''}
            
            ${shift.late_check_in ? '<p class="text-warning mb-2">⚠Late check-in</p>' : ''}
            ${shift.early_check_out ? '<p class="text-warning mb-2">⚠Early check-out</p>' : ''}
            
            <div class="d-flex gap-2">
              ${!shift.check_in && shift.status === 'planned' ? `
                <button onclick="doctorDashboard.startCheckInOut('${shift.id}')" 
                        class="btn btn-success btn-sm">
                  Check In
                </button>
              ` : ''}

              
              ${shift.check_in && !shift.check_out ? `
                <button onclick="doctorDashboard.startCheckInOut('${shift.id}')" 
                        class="btn btn-warning btn-sm">
                  Check Out
                </button>
              ` : ''}
              
              <button onclick="doctorDashboard.viewShiftDetails('${shift.id}')" 
                      class="btn btn-outline btn-sm">
                Details
              </button>
            </div>
          </div>
        </div>
      `;
    });
    
    html += '</div>';
    container.innerHTML = html;
  }
  updateUpcomingShifts(shifts) {
    const container = document.getElementById('upcoming-shifts');
    if (!container) return;
    // Filter out today's shifts and sort by date
    const today = new Date().toISOString().split('T')[0];
    const upcoming = shifts
      .filter(shift => shift.date > today)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
    if (upcoming.length === 0) {
      container.innerHTML = '<p class="text-center text-secondary">No upcoming shifts</p>';
      return;
    }
    let html = '<div class="d-flex flex-column gap-2">';
    
    upcoming.forEach(shift => {
      const statusClass = `status-${shift.status}`;
      
      html += `
        <div class="card">
          <div class="card-body">
            <div class="d-flex align-center justify-between mb-2">
              <h4>${app.formatDate(shift.date)}</h4>
              <span class="status-badge ${statusClass}">${shift.status.toUpperCase()}
</span>
            </div>
            
            <p class="mb-2"><strong>${shift.department_name}</strong></p>
            <p class="mb-2">${app.formatTime(shift.start_time)} - ${app.formatTime(shift.end_time)}</p>
            <p class="mb-2">${shift.day_night ? 'Night Shift' : 'Day Shift'}</p>
            
            <div class="d-flex gap-2">
              <button onclick="doctorDashboard.setReminder('${shift.id}')" 
                      class="btn btn-outline btn-sm">
                Remind Me
              </button>
            </div>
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
  startCheckInOut(shiftId = null) {
    if (shiftId) {
      // Direct to check-in page with specific shift
      window.location.href = `/doctor/checkin.html?shiftId=${shiftId}`;
    } else {
      // Go to QR scanner
      window.location.href = '/doctor/checkin.html';
    }
  }
  viewShiftDetails(shiftId) {
    // Could open a modal or navigate to detail page
    app.showNotification('Shift details feature coming soon', 'info');
  }
  async setReminder(shiftId) {
    if ('Notification' in window && Notification.permission === 'granted') {
      const shift = this.currentShifts.find(s => s.id === shiftId) || 
                    this.upcomingShifts.find(s => s.id === shiftId);
      
      if (shift) {
        const shiftStart = new Date(`${shift.date}T${shift.start_time}`);
        const reminderTime = new Date(shiftStart.getTime() - 60 * 60 * 1000); // 1 hour before
        
        if ('showTrigger' in Notification.prototype) {
          const registration = await navigator.serviceWorker.ready;
          await registration.showNotification('Shift Reminder', {
            body: `Your shift at ${shift.department_name} starts in 1 hour`,
            tag: `reminder-${shiftId}`,
            showTrigger: new TimestampTrigger(reminderTime),
            icon: '/icons/icon-192x192.png'
          });
          
          app.showNotification('Reminder set for 1 hour before shift', 'success');
        } else {
          // Fallback: Use setTimeout (less reliable)
          const timeUntil = reminderTime - Date.now();
          if (timeUntil > 0) {
            setTimeout(() => {
              new Notification('Shift Reminder', {
                body: `Your shift at ${shift.department_name} starts in 1 hour`,
                icon: '/icons/icon-192x192.png'
              });
            }, timeUntil);
            
            app.showNotification('Reminder set for 1 hour before shift', 'success');
          }
        }
      }
    } else if ('Notification' in window && Notification.permission !== 'denied') {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        this.setReminder(shiftId);
      }
    }
  }
  setupEventListeners() {
    // Refresh button
    const refreshBtn = document.getElementById('refresh-btn');
    if (refreshBtn) {
refreshBtn.addEventListener('click', () => this.loadDashboardData());
}
// Check in/out button
const checkInOutBtn = document.getElementById('check-in-out-btn');
if (checkInOutBtn) {
checkInOutBtn.addEventListener('click', () => this.startCheckInOut());
}
// View history button
const historyBtn = document.getElementById('history-btn');
if (historyBtn) {
historyBtn.addEventListener('click', () => {
window.location.href = '/doctor/history.html';
});
}
}
startAutoRefresh() {
// Refresh every 5 minutes
setInterval(() => {
this.loadDashboardData();
}, 5 * 60 * 1000);
}
}
// Initialize dashboard when page loads
document.addEventListener('DOMContentLoaded', () => {
if (window.location.pathname.includes('doctor/index.html')) {
window.doctorDashboard = new DoctorDashboard();
}
});