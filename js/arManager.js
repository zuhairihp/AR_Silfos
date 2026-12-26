/**
 * Silfosing 3D — Hybrid Augmented Reality Manager
 * Supports:
 *   1. Native 6-DoF WebXR ('immersive-ar') on Android Chrome (ARCore):
 *      - Anchor pipe in real space, hover phone 360° around copper tube,
 *        and push/pull phone forward & backward to control real torch distance!
 *   2. Camera-Passthrough AR + Handheld Phone-as-Torch (Gyroscope + Forward/Back Linear Motion)
 *      on iPad Safari, iPhone, Android, & Webcam devices.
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

      // Handheld AR Mode: phone itself acts as the 3D Torch!
      // Move phone around copper pipe to orbit/aim, push/pull forward & backward to adjust torch distance.
      this.handheldMode = true;

      // Gyroscope (360° hover) & Linear Accelerometer (forward/back depth) for Camera-Passthrough AR
      this.gyroEnabled = false;
      this.gyroBaseAlpha = null;
      this.gyroBaseBeta = null;
      this.gyroBaseGamma = null;
      this.gyroOffsetYaw = 0;   // left/right sweep along pipe X
      this.gyroOffsetPitch = 0; // up/down hover around pipe circumference
      this.gyroOrbitRad = 0;    // continuous hover orbit angle

      // Forward/backward motion integration (for non-WebXR phones/tablets)
      this.motionDepthMm = 7.0; // live phone-to-pipe distance controlled by pushing/pulling phone
      this.motionVelZ = 0;
      this.lastMotionTime = 0;
      this.motionActive = false;
      this.motionStillSec = 0;
      this.motionBias = null;
      this.motionSmooth = 0;

      // Kedudukan paksi asas sumpitan; giroskop menambah offset MUTLAK di atasnya (tiada hanyutan)
      this.axialBase = 0;
      // Nombor sesi AR: mengesan pengguna yang keluar sementara kamera masih dibuka
      this.enterToken = 0;

      // AR Transform controls (compact realistic default for tablets)
      this.arScale = 0.5;

      this.videoEl = document.getElementById('ar-camera-feed');
      this.onOrientation = this.onOrientation.bind(this);
      this.onDeviceMotion = this.onDeviceMotion.bind(this);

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
      const token = ++this.enterToken;

      // Option A: Native 6-DoF WebXR AR (Android Chrome ARCore)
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
          this.handheldMode = true;

          this.scene3d.enableWebXRSession(session);
          this.scene3d.setARModeVisuals(true, this.arScale);
          this.scene3d.requestXRAnchorInFront();

          session.addEventListener('end', () => {
            this.xrSession = null;
            if (this.active) this.exitAR();
          });

          this.engine.addAlert(
            'success',
            'Mod WebXR AR Aktif! Telefon kini menjadi sumpitan api — gerakkan telefon keliling paip & dekat/jauhkan untuk jarak api!'
          );
          this.notifyUI();
          return true;
        } catch (err) {
          this.engine.addAlert('info', 'Beralih ke Mod AR Kamera Langsung + Sensor Pegang Telefon...');
        }
      }

      // Option B: Universal Camera-Passthrough AR (works on iPad Safari, iPhone, Android Chrome, & laptops)
      this.active = true;
      this.arType = 'preview';
      this.arScale = 0.5;
      this.axialBase = Math.max(-1.15, Math.min(1.15, this.engine.state.torch.axialPos));
      this.handheldMode = true;
      this.motionDepthMm = this.engine.state.torch.distanceMm || 7.0;
      this.scene3d.setARModeVisuals(true, this.arScale);
      this.notifyUI();

      // Try enabling motion/gyro sensors automatically where browser permits without prompt (Android)
      this.tryAutoEnableSensors();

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
          if (token !== this.enterToken || !this.active) {
            // Pengguna sudah keluar AR sebelum kamera sempat dibuka: matikan kamera serta-merta
            stream.getTracks().forEach((tr) => tr.stop());
            return false;
          }
          this.cameraStream = stream;
          if (this.videoEl) {
            this.videoEl.srcObject = stream;
            this.videoEl.classList.add('active');
            await this.videoEl.play().catch(() => {});
          }
          if (token !== this.enterToken || !this.active) return false;
          this.arType = 'camera';
          this.engine.addAlert(
            'success',
            'Mod AR Aktif! Gerakkan telefon keliling paip & ke depan/belakang (atau aktifkan Giroskop pada iPad) untuk kawal sumpitan.'
          );
        } catch (err) {
          if (token !== this.enterToken || !this.active) return false;
          this.arType = 'preview';
          if (this.videoEl) this.videoEl.classList.remove('active');
          this.engine.addAlert(
            'warn',
            'Kamera tidak dapat diakses (tiada kamera / bukan HTTPS). Mod Pratonton AR Pegang Telefon aktif.'
          );
        }
      } else {
        this.arType = 'preview';
        this.engine.addAlert(
          'warn',
          'Akses kamera memerlukan sambungan HTTPS pada telefon/tablet. Memaparkan Mod Pratonton AR.'
        );
      }

      this.notifyUI();
      return true;
    }

    tryAutoEnableSensors() {
      // Android browsers allow DeviceOrientation & DeviceMotion without iOS requestPermission prompt
      const needsIOSPrompt =
        (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') ||
        (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function');

      if (!needsIOSPrompt && typeof window.DeviceOrientationEvent !== 'undefined') {
        this.enableSensorsDirect();
      }
    }

    enableSensorsDirect() {
      this.axialBase = Math.max(-1.15, Math.min(1.15, this.engine.state.torch.axialPos));
      this.motionStillSec = 0;
      this.motionBias = null;
      this.motionSmooth = 0;
      this.gyroBaseAlpha = null;
      this.gyroBaseBeta = null;
      this.gyroBaseGamma = null;
      this.gyroOffsetYaw = 0;
      this.gyroOffsetPitch = 0;
      this.gyroOrbitRad = 0;
      this.motionVelZ = 0;
      this.lastMotionTime = 0;
      this.gyroEnabled = true;

      window.addEventListener('deviceorientation', this.onOrientation);
      if (typeof window.DeviceMotionEvent !== 'undefined') {
        window.addEventListener('devicemotion', this.onDeviceMotion);
        this.motionActive = true;
      }
    }

    async exitAR() {
      if (!this.active) return;
      this.enterToken += 1; // batalkan permintaan kamera yang masih menunggu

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

    toggleHandheldMode() {
      this.handheldMode = !this.handheldMode;
      this.engine.addAlert(
        'info',
        this.handheldMode
          ? 'Mod Sumpitan Pegang Telefon AKTIF — halakan & gerakkan telefon keliling paip serta ke depan/belakang!'
          : 'Mod Sumpitan Sentuh Skrin AKTIF — seret 1 jari pada skrin untuk menggerakkan sumpitan.'
      );
      this.notifyUI();
    }

    async toggleGyro() {
      if (this.gyroEnabled) {
        this.disableGyro();
        this.engine.addAlert('info', 'Sensor Giroskop & Gerakan Depan/Belakang dimatikan.');
        this.notifyUI();
        return;
      }

      // iOS 13+ Safari requires explicit permission request inside a user click gesture
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        try {
          const resp = await DeviceOrientationEvent.requestPermission();
          if (resp !== 'granted') {
            this.engine.addAlert('warn', 'Kebenaran sensor giroskop ditolak oleh iPad/iPhone.');
            return;
          }
        } catch (e) {
          this.engine.addAlert('warn', 'Sensor giroskop tidak tersedia pada peranti ini.');
          return;
        }
      }
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        try {
          await DeviceMotionEvent.requestPermission();
        } catch (e) {}
      }

      if (typeof window.DeviceOrientationEvent === 'undefined') {
        this.engine.addAlert('warn', 'Peranti ini tidak menyokong sensor giroskop.');
        return;
      }

      this.enableSensorsDirect();
      this.engine.addAlert(
        'success',
        'Sensor Telefon Aktif! Gerakkan telefon keliling paip & tolak ke depan/belakang untuk laras jarak api.'
      );
      this.notifyUI();
    }

    disableGyro() {
      if (this.gyroEnabled) this.axialBase = Math.max(-1.15, Math.min(1.15, this.engine.state.torch.axialPos));
      this.gyroEnabled = false;
      this.motionActive = false;
      this.gyroOffsetYaw = 0;
      this.gyroOffsetPitch = 0;
      this.gyroOrbitRad = 0;
      this.motionVelZ = 0;
      window.removeEventListener('deviceorientation', this.onOrientation);
      window.removeEventListener('devicemotion', this.onDeviceMotion);
    }

    onOrientation(e) {
      if (!this.gyroEnabled || e.beta === null || e.gamma === null) return;
      const alpha = e.alpha !== null ? e.alpha : 0;

      if (this.gyroBaseBeta === null) {
        this.gyroBaseAlpha = alpha;
        this.gyroBaseBeta = e.beta;
        this.gyroBaseGamma = e.gamma;
      }

      // Shortest angular delta for compass yaw (alpha)
      let dAlpha = alpha - this.gyroBaseAlpha;
      if (dAlpha > 180) dAlpha -= 360;
      if (dAlpha < -180) dAlpha += 360;

      const dBeta = Math.max(-75, Math.min(75, e.beta - this.gyroBaseBeta));
      const dGamma = Math.max(-75, Math.min(75, e.gamma - this.gyroBaseGamma));

      // Pitch/tilt lets user hover over top/front/bottom of copper pipe
      this.gyroOffsetPitch = (dBeta * Math.PI) / 180;
      // Left/right sweep combines yaw & roll for natural hand-held aiming
      this.gyroOffsetYaw = ((dGamma * 0.7 - dAlpha * 0.65) * Math.PI) / 180;
      this.gyroOrbitRad = (dBeta * 1.4 * Math.PI) / 180;
    }

    onDeviceMotion(e) {
      if (!this.gyroEnabled || !this.active || !this.handheldMode) return;
      // Skip if WebXR is already giving exact 6-DoF positional tracking!
      if (this.arType === 'webxr') return;

      const acc = e.acceleration;
      if (!acc || acc.z === null || acc.z === undefined) return;

      const now = performance.now();
      if (!this.lastMotionTime) {
        this.lastMotionTime = now;
        return;
      }
      const dt = Math.min(0.08, (now - this.lastMotionTime) / 1000);
      this.lastMotionTime = now;

      // Kamiran pecutan -> halaju (m/s) -> sesaran. Fasa nyahpecutan membatalkan halaju, jadi jarak
      // KEKAL selepas telefon berhenti. Halaju disifarkan apabila telefon pegun (elak hanyutan sensor).
      // Purata perlahan membuang ralat tetap (bias) sensor.
      if (this.motionBias === null) this.motionBias = acc.z;
      this.motionBias += (acc.z - this.motionBias) * Math.min(1, dt / 1.5);
      const az = acc.z - this.motionBias;
      // Pelicinan ~0.08 s supaya getaran tangan tidak dianggap sebagai tolakan
      this.motionSmooth += (az - this.motionSmooth) * Math.min(1, dt / 0.08);
      this.motionStillSec = Math.abs(this.motionSmooth) < 0.12 ? this.motionStillSec + dt : 0;
      if (this.motionStillSec > 0.18) {
        this.motionVelZ = 0;
        return;
      }
      const prevVel = this.motionVelZ;
      this.motionVelZ = Math.max(-1.5, Math.min(1.5, (prevVel + az * dt) * Math.exp(-dt / 4)));

      // Tolak ke depan (-Z) = lebih dekat. 10 cm gerakan telefon ~ 5 mm jarak api.
      const cur = this.engine.state.torch.distanceMm;
      this.motionDepthMm = Math.max(1.4, Math.min(24.0, cur + (prevVel + this.motionVelZ) * 0.5 * dt * 50.0));
      this.engine.state.torch.distanceMm = this.motionDepthMm;
    }

    recenterAR() {
      this.gyroBaseAlpha = null;
      this.gyroBaseBeta = null;
      this.gyroBaseGamma = null;
      this.gyroOffsetYaw = 0;
      this.gyroOffsetPitch = 0;
      this.gyroOrbitRad = 0;
      this.motionVelZ = 0;
      this.motionStillSec = 0;
      this.axialBase = 0;
      this.engine.state.torch.cameraAzimuth = 0;
      if (this.arType === 'webxr' && this.scene3d) {
        this.scene3d.requestXRAnchorInFront();
        this.engine.addAlert('success', 'Paip kuprum dikunci semula di hadapan telefon anda!');
      } else {
        this.engine.addAlert('info', 'Kedudukan paip AR dipusatkan semula.');
      }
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
