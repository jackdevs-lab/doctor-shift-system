class NotificationManager {
constructor() {
this.publicVapidKey = 'BLQNvYjVwYt8Kz6pQ9gXh4R7uJ2mN3cT5xZ8bW1aK0dL4eS7fV9pM2oQ3rT6yU8iW5zX';
this.isSupported = 'Notification' in window && 'serviceWorker' in navigator;
this.init();
}
async init() {
if (!this.isSupported) {
console.warn('Notifications not supported');
return;
}
await this.checkPermission();
await this.registerServiceWorker();
if (Notification.permission === 'granted') {
await this.subscribeToPush();
}
}

  async checkPermission() {
    if (Notification.permission === 'default') {
      // Request permission with explanation
      const result = await Notification.requestPermission();
      
      if (result === 'granted') {
        app.showNotification('Notifications enabled', 'success');
      } else if (result === 'denied') {
        console.warn('Notifications denied by user');
      }
    }
    
    return Notification.permission;
  }
  async registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    
    try {
      this.registration = await navigator.serviceWorker.register('/sw.js');
      console.log('Service Worker registered for notifications');
    } catch (error) {
      console.error('Service Worker registration failed:', error);
    }
  }
  async subscribeToPush() {
    if (!this.registration) return;
    
    try {
      const subscription = await this.registration.pushManager.getSubscription();
      
      if (!subscription) {
        // Create new subscription
        const newSubscription = await this.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: this.urlBase64ToUint8Array(this.publicVapidKey)
        });
        
        // Send subscription to server
        await this.sendSubscriptionToServer(newSubscription);
      } else {
        // Already subscribed
        console.log('Already subscribed to push notifications');
      }
    } catch (error) {
      console.error('Push subscription failed:', error);

      
      if (error.name === 'NotAllowedError') {
        app.showNotification('Please enable notifications in browser settings', 'warning');
      }
    }
  }
  async sendSubscriptionToServer(subscription) {
    try {
      const response = await app.apiFetch('/api/notifications/subscribe', {
        method: 'POST',
        body: JSON.stringify(subscription)
      });
      
      if (response.ok) {
        console.log('Push subscription saved to server');
      }
    } catch (error) {
      console.error('Failed to save subscription:', error);
    }
  }
  urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
      .replace(/\-/g, '+')
      .replace(/_/g, '/');
    
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    
    return outputArray;
  }
  async sendLocalNotification(title, options) {
    if (!this.isSupported) return;
    
    if (Notification.permission === 'granted') {
      if (this.registration) {
        // Use Service Worker for persistent notifications
        await this.registration.showNotification(title, {
          ...options,

          icon: options.icon || '/icons/icon-192x192.png',
          badge: '/icons/icon-72x72.png'
        });
      } else {
        // Fallback to regular notifications
        new Notification(title, options);
      }
    }
  }
  async scheduleNotification(title, options, triggerTime) {
    if (!this.isSupported || !('showTrigger' in Notification.prototype)) {
      // Fallback to setTimeout for browsers without scheduling API
      const timeUntil = triggerTime - Date.now();
      if (timeUntil > 0) {
        setTimeout(() => {
          this.sendLocalNotification(title, options);
        }, timeUntil);
      }
      return;
    }
    
    if (this.registration && Notification.permission === 'granted') {
      try {
        await this.registration.showNotification(title, {
          ...options,
          icon: options.icon || '/icons/icon-192x192.png',
          showTrigger: new TimestampTrigger(triggerTime)
        });
        
        console.log('Notification scheduled for', new Date(triggerTime));
      } catch (error) {
        console.error('Failed to schedule notification:', error);
      }
    }
  }
  async scheduleShiftReminder(shift) {
    const shiftStart = new Date(`${shift.date}T${shift.start_time}`);
    const reminderTime = new Date(shiftStart.getTime() - 60 * 60 * 1000); // 1 hour b
efore
    
    await this.scheduleNotification(
      'Shift Reminder',
      {
        body: `Your shift at ${shift.department_name} starts in 1 hour`,
        tag: `reminder-${shift.id}`,
        data: { url: '/doctor/index.html' }
      },
      reminderTime
    );
  }
  async scheduleMissedShiftAlert(shift) {
    const shiftStart = new Date(`${shift.date}T${shift.start_time}`);
    const alertTime = new Date(shiftStart.getTime() + 30 * 60 * 1000); // 30 minutes after start

    await this.scheduleNotification(
      'Missed Shift Alert',
      {
        body: `${shift.doctor_name} missed their shift at ${shift.department_name}`,
        tag: `missed-${shift.id}`,
        data: { url: '/hr/index.html' }
      },
      alertTime
    );
  }
  async unsubscribeFromPush() {
    if (!this.registration) return;
    
    try {
      const subscription = await this.registration.pushManager.getSubscription();
      if (subscription) {
        await subscription.unsubscribe();
        console.log('Unsubscribed from push notifications');
      }
    } catch (error) {
      console.error('Unsubscribe failed:', error);
    }
  }
  // UI Controls
  setupNotificationControls() {
    const container = document.getElementById('notification-controls');
    if (!container) return;
    
    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Notification Settings</h3>
        </div>
        <div class="card-body">
          <div class="form-check mb-3">
            <input type="checkbox" id="enable-notifications" class="form-check-input" 
                   ${Notification.permission === 'granted' ? 'checked' : ''}>
            <label for="enable-notifications" class="form-check-label">
              Enable Push Notifications
            </label>
          </div>
          
          <div class="form-check mb-3">
            <input type="checkbox" id="shift-reminders" class="form-check-input" checked>
            <label for="shift-reminders" class="form-check-label">
              Shift Reminders (1 hour before)
            </label>
          </div>
          
          <div class="form-check mb-3">
            <input type="checkbox" id="checkout-reminders" class="form-check-input" checked>
            <label for="checkout-reminders" class="form-check-label">
              Check-out Reminders
            </label>
          </div>
          
          <div class="form-check mb-3">
            <input type="checkbox" id="missed-shift-alerts" class="form-check-input" 
                   ${app.user?.role === 'admin' || app.user?.role === 'hr' ? 'checked' : 'disabled'}>
            <label for="missed-shift-alerts" class="form-check-label">
              Missed Shift Alerts
            </label>
          </div>
          
          <button onclick="notificationManager.testNotification()" class="btn btn-outline btn-sm">
            Test Notification
          </button>
        </div>
      </div>
    `;
    
    // Add event listeners
    const enableCheckbox = document.getElementById('enable-notifications');
    enableCheckbox.addEventListener('change', async (e) => {
      if (e.target.checked) {
        await this.checkPermission();
        await this.subscribeToPush();

} else {
await this.unsubscribeFromPush();
}
});
}
async testNotification() {
await this.sendLocalNotification('Test Notification', {
body: 'This is a test notification from the Hospital Shift System',
icon: '/icons/icon-192x192.png',
data: { url: window.location.href }
});
app.showNotification('Test notification sent', 'success');
}
}
// Initialize notification manager
window.notificationManager = new NotificationManager();
// Request notification permission on user interaction
document.addEventListener('DOMContentLoaded', () => {
// Add notification controls to settings page
if (window.location.pathname.includes('settings')) {
notificationManager.setupNotificationControls();
}
// Request permission on first interaction
document.addEventListener('click', async () => {
if (Notification.permission === 'default') {
await notificationManager.checkPermission();
}
}, { once: true });
});