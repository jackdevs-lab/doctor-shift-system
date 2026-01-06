// Global application state and utilities
class HospitalShiftApp {
constructor() {
this.apiBase = '/api';
this.user = null;
this.offlineActions = [];
this.init();
}
async init() {
this.checkLoginStatus();
this.registerServiceWorker();
this.setupOfflineDetection();
this.setupAutoLogout();
}
async checkLoginStatus() {
try {
const response = await fetch('/api/auth/session');
const data = await response.json();
if (data.loggedIn) {
this.user = data.user;
this.updateUIForUser();
} else {
this.redirectToLogin();
}
} catch (error) {
console.warn('Could not check session, might be offline');
this.showOfflineBanner();
}
}
updateUIForUser() {
    // Update user info in navbar
    const userInfoElements = document.querySelectorAll('.user-info');
    userInfoElements.forEach(el => {
      const nameSpan = el.querySelector('.user-name');
      const roleSpan = el.querySelector('.user-role');
      
      if (nameSpan) nameSpan.textContent = this.user.fullName;
      if (roleSpan) {
        roleSpan.textContent = this.user.role.toUpperCase();
        roleSpan.className = `role-badge role-${this.user.role}`;
      }
    });
    // Show/hide elements based on role
    if (this.user.role === 'doctor') {
      document.querySelectorAll('.doctor-only').forEach(el => el.style.display = '');
      document.querySelectorAll('.admin-only').forEach(el => el.style.display = 'none');
    } else {
      document.querySelectorAll('.doctor-only').forEach(el => el.style.display = 'none');
      document.querySelectorAll('.admin-only').forEach(el => el.style.display = '');
    }
  }
  async registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js');
        console.log('Service Worker registered:', registration);
        
        // Check for updates
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              this.showUpdateNotification();
            }
          });
        });
      } catch (error) {
        console.error('Service Worker registration failed:', error);
      }
    }
  }
  setupOfflineDetection() {
    window.addEventListener('online', () => {
      this.hideOfflineBanner();
      this.syncOfflineActions();
    });
    window.addEventListener('offline', () => {
      this.showOfflineBanner();
    });
    if (!navigator.onLine) {
      this.showOfflineBanner();
    }
  }
  showOfflineBanner() {
    let banner = document.getElementById('offline-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'offline-banner';
      banner.className = 'notification-banner bg-warning';
      banner.innerHTML = `
        <div class="d-flex align-center justify-between">
          <span>You are offline. Some features may be limited.</span>
          <button onclick="app.hideOfflineBanner()" class="btn btn-sm">×</button>
        </div>
      `;
      document.body.appendChild(banner);
    }
    banner.style.display = 'block';
  }
  hideOfflineBanner() {
    const banner = document.getElementById('offline-banner');
    if (banner) banner.style.display = 'none';
  }
  showUpdateNotification() {
    const banner = document.createElement('div');
    banner.className = 'notification-banner bg-info';
    banner.innerHTML = `
      <div class="d-flex align-center justify-between">
        <span>A new version is available!</span>
        <button onclick="location.reload()" class="btn btn-sm btn-primary">Update</bu
tton>
      </div>
    `;
    document.body.appendChild(banner);
    
    setTimeout(() => banner.remove(), 10000);
  }
  async syncOfflineActions() {
    if ('serviceWorker' in navigator && 'sync' in registration) {
      try {
        await registration.sync.register('sync-attendance');
      } catch (error) {
        console.error('Background sync registration failed:', error);
      }
    }
  }
  setupAutoLogout() {
    // Auto logout after 24 hours of inactivity
    let idleTimer;
    
    const resetTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        this.logout();
      }, 24 * 60 * 60 * 1000); // 24 hours
    };
    
    ['click', 'mousemove', 'keypress'].forEach(event => {
      document.addEventListener(event, resetTimer);
    });
    
    resetTimer();
  }
  async logout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      // Ignore errors if offline
    }
    localStorage.clear();
    sessionStorage.clear();
    window.location.href = '/login.html';
  }
  // API wrapper with offline support
  async apiFetch(endpoint, options = {}) {
    const url = `${this.apiBase}${endpoint}`;
    
    // Add CSRF token if available
    const csrfToken = this.getCsrfToken();
    if (csrfToken) {
      options.headers = {
        ...options.headers,
        'X-CSRF-Token': csrfToken
      };
    }
    
    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options.headers
        }
      });
      
      if (response.status === 401) {
        this.redirectToLogin();
        throw new Error('Unauthorized');
      }
      
      return response;
    } catch (error) {
      if (!navigator.onLine && options.method !== 'GET') {
        // Store action for offline sync
        await this.storeOfflineAction(endpoint, options);
        throw new Error('Action queued for offline sync');
      }
      throw error;
    }
  }
  async storeOfflineAction(endpoint, options) {
    const action = {
      url: `${this.apiBase}${endpoint}`,
      method: options.method || 'GET',
      data: options.body ? JSON.parse(options.body) : null,
      timestamp: new Date().toISOString()
    };
    
    if ('indexedDB' in window) {
      try {
        const db = await this.openOfflineDB();
        const tx = db.transaction(['actions'], 'readwrite');
        const store = tx.objectStore('actions');
        await store.add(action);
        
        this.showNotification('Action saved for offline sync', 'info');
      } catch (error) {
        console.error('Failed to store offline action:', error);
      }
    } else {
      // Fallback to localStorage
      this.offlineActions.push(action);
      localStorage.setItem('offlineActions', JSON.stringify(this.offlineActions));
    }
  }
  openOfflineDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('attendance-offline', 1);
      
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }
  getCsrfToken() {
    return document.querySelector('meta[name="csrf-token"]')?.content;
  }
  redirectToLogin() {
    if (!window.location.pathname.includes('login.html')) {
      window.location.href = '/login.html';
    }
  }
  showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification-banner bg-${type}`;
    notification.innerHTML = `
      <div class="d-flex align-center justify-between">
        <span>${message}</span>
        <button onclick="this.parentElement.parentElement.remove()" class="btn btn-s
m">×</button>
      </div>
    `;
    document.body.appendChild(notification);
    
    setTimeout(() => notification.remove(), 5000);
  }
formatDate(dateString) {
const date = new Date(dateString);
return date.toLocaleDateString();
}
formatTime(timeString) {
if (!timeString) return '';
const [hours, minutes] = timeString.split(':');
const hour = parseInt(hours);
const ampm = hour >= 12 ? 'PM' : 'AM';
const hour12 = hour % 12 || 12;
return `${hour12}:${minutes} ${ampm}`;
}
formatDateTime(dateTimeString) {
if (!dateTimeString) return '';
const date = new Date(dateTimeString);
return date.toLocaleString();
}
calculateHours(start, end) {
if (!start || !end) return 0;
const startTime = new Date(start);
const endTime = new Date(end);
const diff = endTime - startTime;
return Math.round((diff / (1000 * 60 * 60)) * 10) / 10;
}
}
// Initialize global app instance
const app = new HospitalShiftApp();
window.app = app;
// Export CSV utility function
function exportToCSV(data, filename) {
const csv = convertToCSV(data);
const blob = new Blob([csv], { type: 'text/csv' });
const url = window.URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = filename || 'export.csv';
document.body.appendChild(a);
a.click();
document.body.removeChild(a);
window.URL.revokeObjectURL(url);
}
function convertToCSV(data) {
if (data.length === 0) return '';
const headers = Object.keys(data[0]);
const rows = data.map(row => 
headers.map(header => {
const value = row[header];
if (value === null || value === undefined) return '';
const stringValue = String(value);
return stringValue.includes(',') ? `"${stringValue.replace(/"/g, '""')}"` : str
ingValue;
}).join(',')
);
return [headers.join(','), ...rows].join('\n');
}