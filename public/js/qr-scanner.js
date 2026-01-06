class QRScanner {
constructor() {
this.html5QrCode = null;
this.scanning = false;
this.currentShiftId = null;
this.init();
}

async init() {
// Check for shiftId in URL
const urlParams = new URLSearchParams(window.location.search);
this.currentShiftId = urlParams.get('shiftId');
await this.loadQRScannerLibrary();
this.setupScanner();
this.setupEventListeners();
this.checkPermissions();
}
async loadQRScannerLibrary() {
// Load html5-qrcode from CDN
if (typeof Html5Qrcode === 'undefined') {
const script = document.createElement('script');
script.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
script.onload = () => this.setupScanner();
document.head.appendChild(script);
}
}
setupScanner() {
if (typeof Html5Qrcode === 'undefined') {
console.error('QR Scanner library not loaded');
return;
}
const scannerContainer = document.getElementById('qr-reader');
if (!scannerContainer) return;
// Create scanner instance
this.html5QrCode = new Html5Qrcode("qr-reader");
// Configure scanner
const config = {
fps: 10,
qrbox: 250,
aspectRatio: 1.0,
disableFlip: false
};
// Start scanner
this.startScanner(config);
}
async startScanner(config) {

    try {
      // Get camera permissions and start
      const cameras = await Html5Qrcode.getCameras();
      
      if (cameras && cameras.length > 0) {
        const cameraId = cameras[0].id; // Use first camera
        
        await this.html5QrCode.start(
          cameraId,
          config,
          this.onScanSuccess.bind(this),
          this.onScanError.bind(this)
        );
        
        this.scanning = true;
        this.updateScannerStatus('active');
        
      } else {
        throw new Error('No cameras found');
      }
    } catch (error) {
      console.error('Failed to start scanner:', error);
      this.updateScannerStatus('error', error.message);
      this.showManualInput();
    }
  }
  onScanSuccess(decodedText) {
    if (!this.scanning) return;
    
    // Stop scanner temporarily to prevent multiple scans
    this.html5QrCode.pause();
    
    // Process the scanned code
    this.processQRCode(decodedText);
    
    // Resume after delay
    setTimeout(() => {
      if (this.scanning) {
        this.html5QrCode.resume();
      }
    }, 2000);
  }
  onScanError(error) {
    // Ignore most errors, they're frequent during scanning
    console.debug('Scan error:', error);
  }
  async processQRCode(qrData) {
    try {
      // Extract department code from QR data
      // Expected format: /checkin?ward=DEPARTMENT_CODE or just DEPARTMENT_CODE
      let departmentCode = qrData;
      
      if (qrData.includes('checkin?ward=')) {
        const url = new URL(qrData, window.location.origin);
        departmentCode = url.searchParams.get('ward');
      } else if (qrData.includes('ward=')) {
        departmentCode = qrData.split('ward=')[1];
      }
      
      if (!departmentCode) {
        throw new Error('Invalid QR code format');
      }
      
      this.updateScannerStatus('processing', `Detected: ${departmentCode}`);
      
      // Send check-in/out request
      const response = await app.apiFetch('/attendance/check', {
        method: 'POST',
        body: JSON.stringify({ departmentCode })
      });
      
      const result = await response.json();
      
      if (response.ok) {
        this.showSuccess(result);
        
        // If we have a specific shiftId, we can close after successful check
        if (this.currentShiftId) {
          setTimeout(() => {
            window.location.href = '/doctor/index.html';
          }, 3000);
        }
      } else {
        this.showError(result.error);
      }
      
    } catch (error) {
      console.error('Process QR code error:', error);
      this.showError(error.message || 'Failed to process QR code');
    }
  }

  updateScannerStatus(status, message = '') {
    const statusElement = document.getElementById('scanner-status');
    const resultElement = document.getElementById('scan-result');
    
    if (statusElement) {
      statusElement.textContent = this.getStatusText(status);
      statusElement.className = `status-badge status-${status}`;
    }
    
    if (resultElement && message) {
      resultElement.textContent = message;
      resultElement.style.display = 'block';
    }
  }
  getStatusText(status) {
    const statusMap = {
      'active': 'SCANNING',
      'processing': 'PROCESSING',
      'success': 'SUCCESS',
      'error': 'ERROR',
      'stopped': 'STOPPED'
    };
    return statusMap[status] || 'UNKNOWN';
  }
  showSuccess(result) {
    this.updateScannerStatus('success', result.message);
    
    // Show success message
    const successDiv = document.createElement('div');
    successDiv.className = 'notification-banner bg-success';
    successDiv.innerHTML = `
      <div class="text-center">
        <h3>✓
 ${result.action === 'checked-in' ? 'Checked In' : 'Checked Out'} Succe
ssfully</h3>
        <p>${result.message}</p>
        <p><small>${new Date().toLocaleTimeString()}</small></p>
        <button onclick="location.reload()" class="btn btn-primary mt-2">
          Scan Again
        </button>
      </div>
    `;
    document.body.appendChild(successDiv);
    
    // Play success sound if available

    this.playSound('success');
  }
  showError(errorMessage) {
    this.updateScannerStatus('error', errorMessage);
    
    // Show error message
    const errorDiv = document.createElement('div');
    errorDiv.className = 'notification-banner bg-danger';
    errorDiv.innerHTML = `
      <div class="text-center">
        <h3>✗ Error</h3>
        <p>${errorMessage}</p>
        <button onclick="this.parentElement.parentElement.remove()" class="btn btn-se
condary mt-2">
          Dismiss
        </button>
      </div>
    `;
    document.body.appendChild(errorDiv);
    
    // Resume scanning after error
    setTimeout(() => {
      if (this.scanning && this.html5QrCode) {
        this.html5QrCode.resume();
        this.updateScannerStatus('active');
      }
    }, 3000);
    
    this.playSound('error');
  }
  showManualInput() {
    const container = document.getElementById('manual-input-container');
    if (!container) return;
    
    container.style.display = 'block';
    
    const form = document.getElementById('manual-input-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('manual-code-input');
      const code = input.value.trim();
      
      if (code) {
        await this.processQRCode(code);
        input.value = '';

      }
    });
  }
  async checkPermissions() {
    try {
      // Check camera permissions
      const permissionStatus = await navigator.permissions.query({ name: 'camera' });
      
      permissionStatus.onchange = () => {
        if (permissionStatus.state === 'denied') {
          this.showManualInput();
          this.updateScannerStatus('error', 'Camera permission denied');
        }
      };
      
    } catch (error) {
      console.warn('Permission query not supported:', error);
    }
  }
  setupEventListeners() {
    // Start/stop scanner button
    const toggleBtn = document.getElementById('toggle-scanner-btn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (this.scanning) {
          this.stopScanner();
          toggleBtn.textContent = 'Start Scanner';
          toggleBtn.className = 'btn btn-success';
        } else {
          this.startScanner({ fps: 10, qrbox: 250 });
          toggleBtn.textContent = 'Stop Scanner';
          toggleBtn.className = 'btn btn-danger';
        }
      });
    }
    
    // Flashlight toggle (if available)
    const flashlightBtn = document.getElementById('flashlight-btn');
    if (flashlightBtn && 'mediaDevices' in navigator) {
      flashlightBtn.addEventListener('click', async () => {
        try {
          const track = await this.getCameraTrack();
          if (track && track.getCapabilities().torch) {
            const torch = track.getSettings().torch || false;
            await track.applyConstraints({ advanced: [{ torch: !torch }] });
            flashlightBtn.textContent = torch ? '🔦 Flash On' : '💡 Flash Off';
          }
        } catch (error) {
          console.warn('Flashlight not supported:', error);
          flashlightBtn.style.display = 'none';
        }
      });
    }
    
    // Switch camera button
    const switchCameraBtn = document.getElementById('switch-camera-btn');
    if (switchCameraBtn) {
      switchCameraBtn.addEventListener('click', async () => {
        await this.switchCamera();
      });
    }
  }
  async getCameraTrack() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    return stream.getVideoTracks()[0];
  }
  async switchCamera() {
    if (!this.html5QrCode) return;
    
    try {
      const cameras = await Html5Qrcode.getCameras();
      if (cameras.length < 2) {
        app.showNotification('Only one camera available', 'info');
        return;
      }
      
      const currentCamera = this.html5QrCode.getRunningTrackCameraId();
      const nextCamera = cameras.find(cam => cam.id !== currentCamera) || cameras[0];
      
      // Stop current scanner
      await this.html5QrCode.stop();
      
      // Start with new camera
      await this.html5QrCode.start(
        nextCamera.id,
        { fps: 10, qrbox: 250 },
        this.onScanSuccess.bind(this),
        this.onScanError.bind(this)
      );
      

      app.showNotification(`Switched to ${nextCamera.label}`, 'info');
      
    } catch (error) {
      console.error('Switch camera error:', error);
      app.showNotification('Failed to switch camera', 'danger');
    }
  }
  async stopScanner() {
    if (this.html5QrCode && this.scanning) {
      try {
        await this.html5QrCode.stop();
        this.scanning = false;
        this.updateScannerStatus('stopped');
      } catch (error) {
        console.error('Stop scanner error:', error);
      }
    }
  }
  playSound(type) {
    // Simple beep sounds using Web Audio API
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      
      oscillator.frequency.value = type === 'success' ? 800 : 400;
      oscillator.type = 'sine';
      
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
      
      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.5);
      
    } catch (error) {
      console.warn('Audio not supported:', error);
    }
  }
  // Clean up on page unload
  cleanup() {

if (this.scanning) {
this.stopScanner();
}
}
}
// Initialize scanner when page loads
document.addEventListener('DOMContentLoaded', () => {
if (window.location.pathname.includes('checkin.html')) {
window.qrScanner = new QRScanner();
// Clean up on page unload
window.addEventListener('beforeunload', () => {
if (window.qrScanner) {
window.qrScanner.cleanup();
}
});
}
});