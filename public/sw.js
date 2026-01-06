const CACHE_NAME = 'hospital-shift-v1';
const OFFLINE_URL = '/offline.html';
const STATIC_CACHE_URLS = [
'/',
'/login.html',
'/css/style.css',
'/js/main.js',
'/js/notifications.js',
'/icons/icon-192x192.png',
'/icons/icon-512x512.png',
'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'
];
// Install event - cache static assets
self.addEventListener('install', event => {
event.waitUntil(
caches.open(CACHE_NAME)
.then(cache => {
console.log('Caching static assets');
return cache.addAll(STATIC_CACHE_URLS);
})
.then(() => {
console.log('Service Worker installed');
return self.skipWaiting();
})
);
});
// Activate event - clean up old caches
self.addEventListener('activate', event => {
event.waitUntil(
caches.keys().then(cacheNames => {
return Promise.all(
cacheNames.map(cacheName => {
if (cacheName !== CACHE_NAME) {
console.log('Deleting old cache:', cacheName);
return caches.delete(cacheName);
}
})
);
}).then(() => {
console.log('Service Worker activated');
return self.clients.claim();
})
);
});
// Fetch event - network first, fallback to cache
self.addEventListener('fetch', event => {
// Skip cross-origin requests
if (!event.request.url.startsWith(self.location.origin)) {
return;
}

  // Skip API calls from cache
  if (event.request.url.includes('/api/')) {
    // Network only for API calls
    return;
  }
  
  event.respondWith(
    fetch(event.request)
      .then(response => {
        // Cache successful responses
        if (response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        // Network failed, try cache
        return caches.match(event.request)
          .then(response => {
            if (response) {
              return response;
            }
            // If not in cache and it's a page request, show offline page
            if (event.request.mode === 'navigate') {
              return caches.match(OFFLINE_URL);
            }
            return new Response('Network error', { status: 408 });
          });
      })
  );
});
// Push notification event
self.addEventListener('push', event => {
  let data = {};
  if (event.data) {
    data = event.data.json();
  }
  
  const options = {
    body: data.body || 'Notification from Hospital Shift System',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-72x72.png',
    vibrate: [100, 50, 100],
    data: {
      url: data.url || '/'
    },
    actions: [
      {
        action: 'open',
        title: 'Open'
      },
      {
        action: 'close',
        title: 'Close'
      }
    ]
  };
  
  event.waitUntil(
    self.registration.showNotification(
      data.title || 'Shift System Notification',
      options
    )
  );
});
// Notification click event
self.addEventListener('notificationclick', event => {
  event.notification.close();
  
  if (event.action === 'close') {
    return;
  }
  
  const urlToOpen = event.notification.data.url || '/';
  
  event.waitUntil(
    clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    }).then(windowClients => {
      // Check if there's already a window/tab open with the target URL
      for (const client of windowClients) {
        if (client.url === urlToOpen && 'focus' in client) {
          return client.focus();
        }
      }
      // If not, open a new window/tab
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);

      }
    })
  );
});
// Background sync for offline actions
self.addEventListener('sync', event => {
  if (event.tag === 'sync-attendance') {
    event.waitUntil(syncAttendance());
  }
});
// Function to sync offline attendance actions
async function syncAttendance() {
  const db = await openAttendanceDB();
  const offlineActions = await getAllOfflineActions(db);
  
  for (const action of offlineActions) {
    try {
      const response = await fetch(action.url, {
        method: action.method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(action.data)
      });
      
      if (response.ok) {
        await deleteOfflineAction(db, action.id);
      }
    } catch (error) {
      console.error('Sync failed for action:', action.id, error);
    }
  }
}
// IndexedDB for offline actions
function openAttendanceDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('attendance-offline', 1);
    
    request.onupgradeneeded = event => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('actions')) {
        db.createObjectStore('actions', { keyPath: 'id', autoIncrement: true });
      }
    };

request.onsuccess = event => resolve(event.target.result);
request.onerror = event => reject(event.target.error);
});
}
function getAllOfflineActions(db) {
return new Promise((resolve, reject) => {
const transaction = db.transaction(['actions'], 'readonly');
const store = transaction.objectStore('actions');
const request = store.getAll();
request.onsuccess = event => resolve(event.target.result);
request.onerror = event => reject(event.target.error);
});
}
function deleteOfflineAction(db, id) {
return new Promise((resolve, reject) => {
const transaction = db.transaction(['actions'], 'readwrite');
const store = transaction.objectStore('actions');
const request = store.delete(id);
request.onsuccess = () => resolve();
request.onerror = event => reject(event.target.error);
});
}