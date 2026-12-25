/**
 * Silfosing 3D — Hybrid Augmented Reality Manager
 * Supports:
 *   1. Native WebXR ('immersive-ar') on Android Chrome (ARCore surface tracking)
 *   2. Camera-Passthrough AR + Gyroscope on iPad Safari, Android, & Webcam devices
 * Namespace: window.SilfosSim.ARManager
 */
window.SilfosSim = window.SilfosSim || {};

(function (ns) {
  'use strict';

  class ARManager {
    constructor(engine, scene3d) {
      this.engine = engine;
      this.scene3d = scene3d;

      this.active = false;
      this.arType = 'none'; // 'none' | 'webxr' | 'camera' | 'preview'
      this.webxrSupported = false;
      this.xrSession = null;
      this.cameraStream = null;

      // Gyroscope state for Camera-Passthrough AR
      this.gyroEnabled = false;
      this.gyroBaseBeta = null;
      this.gyroBaseGamma = null;
      this.gyroOffsetYaw = 0;
      this.gyroOffsetPitch = 0;

      // AR Transform controls (compact realistic default for tablets)
      this.arScale = 0.5;

      this.videoEl = document.getElementById('ar-camera-feed');
      this.onOrientation = this.onOrientation.bind(this);

      this.detectCapabilities();
    }

    async detectCapabilities() {
      if (navigator.xr && typeof navigator.xr.isSessionSupported === 'function') {
        try {
          this.webxrSupported = await navigator.xr.isSessionSupported('immersive-ar');
        } catch (e) {
          this.webxrSupported = false;
        }
      }
      this.notifyUI();
    }

    async enterAR(preferWebXR) {
      if (this.active) return true;

      // Option A: Native WebXR AR (Android Chrome ARCore) if supported & requested
      if (preferWebXR && this.webxrSupported && navigator.xr) {
        try {
          const session = await navigator.xr.requestSession('immersive-ar', {
            optionalFeatures: ['dom-overlay', 'local-floor'],
            domOverlay: { root: document.body },
          });
          this.xrSession = session;
          this.active = true;
          this.arType = 'webxr';
          this.arScale = 0.18; // ~65cm realistic tabletop copper pipe in WebXR meters

          this.scene3d.enableWebXRSession(session);
          this.scene3d.setARModeVisuals(true, this.arScale);

          session.addEventListener('end', () => {
            this.xrSession = null;
            if (this.active) this.exitAR();
          });

          this.engine.addAlert('success', 'Mod WebXR AR Aktif! Gerakkan tablet mengelilingi paip 360° di ruang sebenar.');
          this.notifyUI();
          return true;
        } catch (err) {
          // Gracefully fall back to Camera-Passthrough AR
          this.engine.addAlert('info', 'Beralih ke Mod AR Kamera Langsung (serasi iPad & Android)...');
        }
      }

      // Option B: Universal Camera-Passthrough AR (works on iPad Safari, Android Chrome, & laptops)
      this.active = true;
      this.arType = 'preview';
      this.arScale = 0.5; // Sleek compact tabletop scale by default (resizable 10%..150%)
      this.scene3d.setARModeVisuals(true, this.arScale);
      this.notifyUI();

      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
          this.cameraStream = stream;
          if (this.videoEl) {
            this.videoEl.srcObject = stream;
            this.videoEl.classList.add('active');
            await this.videoEl.play().catch(() => {});
          }
          this.arType = 'camera';
          this.engine.addAlert('success', 'Mod AR Kamera Langsung aktif! Halakan kamera tablet ke atas meja anda.');
        } catch (err) {
          // No camera or permission denied — stay in clean AR Transparent Preview mode so user still sees AR layout
          this.arType = 'preview';
          if (this.videoEl) this.videoEl.classList.remove('active');
          this.engine.addAlert(
            'warn',
            'Kamera tidak dapat diakses (tiada kamera / kebenaran ditolak atau bukan HTTPS). Mod Pratonton AR aktif.'
          );
        }
      } else {
        this.arType = 'preview';
        this.engine.addAlert(
          'warn',
          'Akses kamera memerlukan sambungan HTTPS pada tablet. Memaparkan Mod Pratonton AR.'
        );
      }

      this.notifyUI();
      return true;
    }

    async exitAR() {
      if (!this.active) return;

      if (this.xrSession) {
        try {
          await this.xrSession.end();
        } catch (e) {}
        this.xrSession = null;
      }

      if (this.cameraStream) {
        this.cameraStream.getTracks().forEach((tr) => tr.stop());
        this.cameraStream = null;
      }
      if (this.videoEl) {
        this.videoEl.srcObject = null;
        this.videoEl.classList.remove('active');
      }

      this.disableGyro();
      this.active = false;
      this.arType = 'none';
      this.scene3d.setARModeVisuals(false, 1.0);
      this.engine.addAlert('info', 'Kembali ke Mod 3D Bengkel Penuh.');
      this.notifyUI();
    }

    async toggleAR() {
      if (this.active) {
        await this.exitAR();
      } else {
        await this.enterAR(this.webxrSupported);
      }
    }

    async toggleGyro() {
      if (this.gyroEnabled) {
        this.disableGyro();
        this.notifyUI();
        return;
      }

      // iOS 13+ Safari requires explicit permission request inside a user click gesture
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        try {
          const resp = await DeviceOrientationEvent.requestPermission();
          if (resp !== 'granted') {
            this.engine.addAlert('warn', 'Kebenaran sensor giroskop ditolak oleh iPad/iOS.');
            return;
          }
        } catch (e) {
          this.engine.addAlert('warn', 'Sensor giroskop tidak tersedia pada peranti ini.');
          return;
        }
      }

      if (typeof window.DeviceOrientationEvent === 'undefined') {
        this.engine.addAlert('warn', 'Peranti ini tidak menyokong sensor giroskop.');
        return;
      }

      this.gyroBaseBeta = null;
      this.gyroBaseGamma = null;
      this.gyroEnabled = true;
      window.addEventListener('deviceorientation', this.onOrientation);
      this.engine.addAlert('success', 'Sensor Giroskop AR diaktifkan — condongkan tablet untuk melihat sudut paip.');
      this.notifyUI();
    }

    disableGyro() {
      this.gyroEnabled = false;
      this.gyroOffsetYaw = 0;
      this.gyroOffsetPitch = 0;
      window.removeEventListener('deviceorientation', this.onOrientation);
    }

    onOrientation(e) {
      if (!this.gyroEnabled || e.beta === null || e.gamma === null) return;
      if (this.gyroBaseBeta === null) {
        this.gyroBaseBeta = e.beta;
        this.gyroBaseGamma = e.gamma;
      }
      const dBeta = Math.max(-45, Math.min(45, e.beta - this.gyroBaseBeta));
      const dGamma = Math.max(-45, Math.min(45, e.gamma - this.gyroBaseGamma));
      this.gyroOffsetPitch = (dBeta * Math.PI) / 180;
      this.gyroOffsetYaw = (dGamma * Math.PI) / 180;
    }

    recenterAR() {
      this.gyroBaseBeta = null;
      this.gyroBaseGamma = null;
      this.gyroOffsetYaw = 0;
      this.gyroOffsetPitch = 0;
      this.engine.state.torch.cameraAzimuth = 0;
      this.engine.addAlert('info', 'Kedudukan paip AR dipusatkan semula.');
      this.notifyUI();
    }

    setARScale(scale) {
      this.arScale = Math.max(0.1, Math.min(1.5, Math.round(scale * 100) / 100));
      if (this.active) {
        this.scene3d.setARScale(this.arScale);
      }
      this.notifyUI();
    }

    adjustARScale(delta) {
      this.setARScale(this.arScale + delta);
    }

    notifyUI() {
      if (ns.UI && ns.UI.updateARControls) {
        ns.UI.updateARControls(this);
      }
    }
  }

  ns.ARManager = ARManager;
})(window.SilfosSim);
