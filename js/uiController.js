/**
 * Silfosing 3D — HUD, Phase Controls, 360-Degree Ring Visualizer & Score Report Controller
 * Namespace: window.SilfosSim.UI
 */
window.SilfosSim = window.SilfosSim || {};

(function (ns) {
  'use strict';

  class UIController {
    constructor(engine, scene3d, arManager) {
      this.engine = engine;
      this.scene3d = scene3d;
      this.arManager = arManager;
      this.lastHudUpdate = 0;

      this.ringCanvas = document.getElementById('ring-canvas');
      this.ringCtx = this.ringCanvas ? this.ringCanvas.getContext('2d') : null;

      this.isTouchDevice =
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0;

      this.bindControls();
      this.initResponsiveLayout();
      this.engine.subscribe((s) => this.renderState(s));
      this.renderState(this.engine.state);
      if (this.arManager) this.updateARControls(this.arManager);
    }

    initResponsiveLayout() {
      // Show touch-tailored control hints on tablets/touchscreens
      const dHint = document.querySelector('.hint-desktop');
      const tHint = document.querySelector('.hint-touch');
      if (this.isTouchDevice && dHint && tHint) {
        dHint.classList.add('hidden');
        tHint.classList.remove('hidden');
      }

      // On narrow tablet portrait viewports, collapse right telemetry panel initially so the pipe is centered
      if (window.innerWidth < 860) {
        this.setPanelCollapsed('right', true);
      }
    }

    setPanelCollapsed(side, collapsed) {
      const panel = document.getElementById(side === 'left' ? 'hud-left-panel' : 'hud-right-panel');
      const expandBtn = document.getElementById(side === 'left' ? 'btn-expand-left' : 'btn-expand-right');
      if (!panel || !expandBtn) return;
      panel.classList.toggle('collapsed', collapsed);
      expandBtn.classList.toggle('hidden', !collapsed);
    }

    updateARControls(ar) {
      const arBtn = document.getElementById('btn-ar-toggle');
      const arToolbar = document.getElementById('ar-toolbar');
      const arBadge = document.getElementById('ar-engine-badge');
      const gyroBtn = document.getElementById('btn-ar-gyro');
      const previewBg = document.getElementById('ar-preview-backdrop');
      const launchTag = document.getElementById('launch-ar-support-tag');

      if (launchTag) {
        launchTag.textContent = ar.webxrSupported
          ? 'WEBXR AR NATIF DIKESAN ✓'
          : 'AR KAMERA + GIROSKOP • IPAD & ANDROID';
      }

      document.body.classList.toggle('ar-active', ar.active);

      if (arBtn) {
        arBtn.textContent = ar.active ? 'Paparan: AR ✓' : 'Paparan: 3D';
        arBtn.classList.toggle('active-ar', ar.active);
      }

      if (arToolbar) {
        arToolbar.classList.toggle('hidden', !ar.active);
      }

      if (arBadge) {
        if (ar.arType === 'webxr') arBadge.textContent = 'WEBXR AR';
        else if (ar.arType === 'camera') arBadge.textContent = 'AR KAMERA LANGSUNG';
        else arBadge.textContent = 'PRATONTON AR';
      }

      if (previewBg) {
        previewBg.classList.toggle('active', ar.active && ar.arType === 'preview');
      }

      if (gyroBtn) {
        gyroBtn.textContent = ar.gyroEnabled ? 'Sensor: ON' : 'Sensor: OFF';
        gyroBtn.classList.toggle('active', ar.gyroEnabled);
      }

      const handheldBtn = document.getElementById('btn-ar-handheld');
      if (handheldBtn) {
        handheldBtn.textContent = ar.handheldMode ? 'Pegang Telefon: ON' : 'Pegang Telefon: OFF';
        handheldBtn.classList.toggle('active', ar.handheldMode);
      }

      const touchHint = document.getElementById('hint-touch-text');
      if (touchHint) {
        touchHint.innerHTML =
          ar.active && ar.handheldMode
            ? '<strong>AR Pegang Telefon:</strong> Gerak telefon keliling paip &amp; ke depan/belakang untuk jarak api &nbsp;|&nbsp; <strong>Butang Oren:</strong> Tahan Suap Rod'
            : '<strong>1 Jari:</strong> Gerak Sumpitan &nbsp;|&nbsp; <strong>2 Jari:</strong> Pusing 360° &amp; Cubit Jarak &nbsp;|&nbsp; <strong>Butang Oren:</strong> Tahan Suap Rod';
      }

      const scaleSlider = document.getElementById('slider-ar-scale');
      const scaleVal = document.getElementById('val-ar-scale');
      const pct = Math.round(ar.arScale * 100);
      if (scaleSlider) scaleSlider.value = pct;
      if (scaleVal) scaleVal.textContent = `${pct}%`;

      this.updateARDepthHUD(this.engine.state);
    }

    updateARDepthHUD(s) {
      const depthHud = document.getElementById('ar-depth-hud');
      const depthPill = document.getElementById('ar-depth-pill');
      if (!depthHud || !depthPill) return;

      const show = Boolean(this.arManager && this.arManager.active && this.arManager.handheldMode && s.phase === 4);
      depthHud.classList.toggle('hidden', !show);
      if (!show) return;

      const d = s.torch.distanceMm;
      depthPill.className = 'ar-depth-pill';
      if (d < 2.5) {
        depthPill.classList.add('danger');
        depthPill.textContent = `TERLALU DEKAT (${d.toFixed(1)} mm) — TARIK TELEFON KE BELAKANG!`;
      } else if (d <= 7.5) {
        depthPill.classList.add('optimal');
        depthPill.textContent = `JARAK OPTIMUM (${d.toFixed(1)} mm) ✓`;
      } else {
        depthPill.textContent = `DEKATKAN TELEFON KE PAIP (${d.toFixed(1)} mm)`;
      }
    }

    bindControls() {
      const eng = this.engine;
      const unlockAudio = () => {
        if (ns.Audio) ns.Audio.init();
      };

      // Phase navigation tabs & Next buttons
      document.querySelectorAll('[data-phase]').forEach((btn) => {
        btn.addEventListener('click', () => {
          unlockAudio();
          eng.setPhase(parseInt(btn.dataset.phase, 10));
        });
      });

      document.querySelectorAll('[data-goto-phase]').forEach((btn) => {
        btn.addEventListener('click', () => {
          unlockAudio();
          eng.setPhase(parseInt(btn.dataset.gotoPhase, 10));
        });
      });

      // Top bar toggles
      document.getElementById('btn-ar-toggle').addEventListener('click', () => {
        unlockAudio();
        if (this.arManager) this.arManager.toggleAR();
      });

      document.getElementById('btn-mode-toggle').addEventListener('click', () => {
        unlockAudio();
        eng.setMode(eng.state.mode === 'guided' ? 'exam' : 'guided');
      });

      // Launch Mode Chooser Modal (3D vs AR)
      const launchModal = document.getElementById('launch-modal');
      const launchModePill = document.getElementById('launch-mode-pill');
      if (launchModePill) {
        launchModePill.addEventListener('click', () => {
          unlockAudio();
          eng.setMode(eng.state.mode === 'guided' ? 'exam' : 'guided');
        });
      }
      const choose3d = document.getElementById('choose-3d-mode');
      if (choose3d) {
        choose3d.addEventListener('click', () => {
          unlockAudio();
          if (launchModal) launchModal.classList.remove('open');
          if (this.arManager && this.arManager.active) this.arManager.exitAR();
        });
      }
      const chooseAr = document.getElementById('choose-ar-mode');
      if (chooseAr) {
        chooseAr.addEventListener('click', async () => {
          unlockAudio();
          if (launchModal) launchModal.classList.remove('open');
          if (this.arManager) {
            await this.arManager.enterAR(this.arManager.webxrSupported);
          }
        });
      }

      // AR Floating Toolbar Controls
      document.getElementById('btn-ar-handheld').addEventListener('click', () => {
        unlockAudio();
        if (this.arManager) this.arManager.toggleHandheldMode();
      });
      document.getElementById('btn-ar-gyro').addEventListener('click', () => {
        unlockAudio();
        if (this.arManager) this.arManager.toggleGyro();
      });
      document.getElementById('slider-ar-scale').addEventListener('input', (e) => {
        if (this.arManager) this.arManager.setARScale(parseFloat(e.target.value) / 100);
      });
      document.getElementById('btn-ar-scale-down').addEventListener('click', () => {
        if (this.arManager) this.arManager.adjustARScale(-0.05);
      });
      document.getElementById('btn-ar-scale-up').addEventListener('click', () => {
        if (this.arManager) this.arManager.adjustARScale(0.05);
      });
      document.getElementById('btn-ar-preset-sm').addEventListener('click', () => {
        if (this.arManager) this.arManager.setARScale(0.25);
      });
      document.getElementById('btn-ar-preset-md').addEventListener('click', () => {
        if (this.arManager) this.arManager.setARScale(0.50);
      });
      document.getElementById('btn-ar-recenter').addEventListener('click', () => {
        if (this.arManager) this.arManager.recenterAR();
      });
      document.getElementById('btn-ar-exit').addEventListener('click', () => {
        if (this.arManager) this.arManager.exitAR();
      });

      // Tablet Collapsible Panel Buttons
      document.getElementById('btn-collapse-left').addEventListener('click', () => this.setPanelCollapsed('left', true));
      document.getElementById('btn-expand-left').addEventListener('click', () => this.setPanelCollapsed('left', false));
      document.getElementById('btn-collapse-right').addEventListener('click', () => this.setPanelCollapsed('right', true));
      document.getElementById('btn-expand-right').addEventListener('click', () => this.setPanelCollapsed('right', false));

      document.getElementById('btn-xray-toggle').addEventListener('click', () => {
        eng.state.xrayMode = !eng.state.xrayMode;
        eng.emit();
      });

      document.getElementById('btn-sound-toggle').addEventListener('click', () => {
        unlockAudio();
        eng.state.soundEnabled = !eng.state.soundEnabled;
        if (ns.Audio) ns.Audio.setEnabled(eng.state.soundEnabled);
        eng.emit();
      });

      document.getElementById('btn-reset').addEventListener('click', () => {
        if (ns.Audio) ns.Audio.playLeakHiss(false, 0);
        eng.reset();
        this.closeReport();
      });

      // Phase 1: PPE & Pipe Prep
      ['goggles', 'gloves', 'apron', 'ventilation'].forEach((k) => {
        document.getElementById(`ppe-${k}`).addEventListener('click', () => {
          unlockAudio();
          eng.togglePPE(k);
        });
      });

      document.getElementById('prep-deburr').addEventListener('click', () => {
        unlockAudio();
        eng.performPrep('deburr');
      });
      document.getElementById('prep-clean').addEventListener('click', () => {
        unlockAudio();
        eng.performPrep('clean');
      });
      document.getElementById('prep-fit').addEventListener('click', () => {
        unlockAudio();
        eng.performPrep('fit');
      });
      document.getElementById('prep-nitrogen').addEventListener('click', () => {
        unlockAudio();
        eng.performPrep('nitrogen');
      });

      // Phase 2: Cylinders & Regulators
      document.getElementById('btn-cyl-o2').addEventListener('click', () => {
        unlockAudio();
        eng.toggleCylinder('o2');
      });
      document.getElementById('btn-cyl-c2').addEventListener('click', () => {
        unlockAudio();
        eng.toggleCylinder('c2h2');
      });

      document.getElementById('slider-reg-o2').addEventListener('input', (e) => {
        unlockAudio();
        eng.setRegulatorPressure('o2', parseFloat(e.target.value));
      });
      document.getElementById('slider-reg-c2').addEventListener('input', (e) => {
        unlockAudio();
        eng.setRegulatorPressure('c2h2', parseFloat(e.target.value));
      });

      // Phase 3: Torch Valves & Ignition
      document.getElementById('slider-torch-c2').addEventListener('input', (e) => {
        unlockAudio();
        eng.setTorchValve('c2h2', parseFloat(e.target.value) / 100);
      });
      document.getElementById('slider-torch-o2').addEventListener('input', (e) => {
        unlockAudio();
        eng.setTorchValve('o2', parseFloat(e.target.value) / 100);
      });

      document.getElementById('btn-spark-lighter').addEventListener('click', () => {
        unlockAudio();
        if (this.scene3d) this.scene3d.triggerSparkBurst();
        eng.igniteTorch(true);
      });
      document.getElementById('btn-bad-lighter').addEventListener('click', () => {
        unlockAudio();
        eng.igniteTorch(false);
      });
      document.getElementById('btn-quick-neutral').addEventListener('click', () => {
        unlockAudio();
        eng.quickNeutralSetup();
      });

      // Phase 4: Brazing Controls (Sidebar Button + Floating Multi-Touch Thumb Pad)
      const holdRodBtn = document.getElementById('btn-hold-rod');
      const touchRodPad = document.getElementById('touch-rod-pad');
      let rodPointerId = null;

      const startRod = (e) => {
        if (e && e.preventDefault) e.preventDefault();
        unlockAudio();
        rodPointerId = e ? e.pointerId : null;
        if (e && e.pointerType === 'mouse' && this.scene3d) this.scene3d.returnTorchToJoint();
        eng.state.brazing.rodFeeding = true;
        holdRodBtn.classList.add('feed-active');
        if (touchRodPad) touchRodPad.classList.add('feeding');
      };
      const stopRod = (e) => {
        if (e && rodPointerId !== null && e.pointerId !== undefined && e.pointerId !== rodPointerId) return;
        rodPointerId = null;
        eng.state.brazing.rodFeeding = false;
        holdRodBtn.classList.remove('feed-active');
        if (touchRodPad) touchRodPad.classList.remove('feeding');
      };
      holdRodBtn.addEventListener('pointerdown', startRod);
      if (touchRodPad) touchRodPad.addEventListener('pointerdown', startRod);
      window.addEventListener('pointerup', stopRod);
      window.addEventListener('pointercancel', stopRod);

      document.getElementById('slider-torch-dist').addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        eng.state.torch.distanceMm = val;
        if (this.arManager) this.arManager.motionDepthMm = val;
      });
      document.getElementById('slider-p4-c2').addEventListener('input', (e) => {
        unlockAudio();
        eng.setTorchValve('c2h2', parseFloat(e.target.value) / 100);
      });
      document.getElementById('slider-p4-o2').addEventListener('input', (e) => {
        unlockAudio();
        eng.setTorchValve('o2', parseFloat(e.target.value) / 100);
      });

      // Phase 5: Shutdown SOP & Leak Test
      document.getElementById('btn-close-c2').addEventListener('click', () => {
        unlockAudio();
        eng.setTorchValve('c2h2', 0);
      });
      document.getElementById('btn-close-o2').addEventListener('click', () => {
        unlockAudio();
        eng.setTorchValve('o2', 0);
      });
      document.getElementById('btn-close-cylinders').addEventListener('click', () => {
        unlockAudio();
        if (eng.state.gas.c2h2CylinderOpen) eng.toggleCylinder('c2h2');
        if (eng.state.gas.o2CylinderOpen) eng.toggleCylinder('o2');
      });
      document.getElementById('btn-pressurize').addEventListener('click', () => {
        unlockAudio();
        eng.pressurizeNitrogenTest();
      });
      document.getElementById('btn-spray-soap').addEventListener('click', () => {
        unlockAudio();
        eng.spraySoapSolution();
      });
      document.getElementById('btn-open-report').addEventListener('click', () => {
        this.openReport();
      });

      // Camera 360 quick angles
      document.querySelectorAll('[data-angle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const deg = parseFloat(btn.dataset.angle);
          eng.state.autoRotate = false;
          eng.state.torch.cameraAzimuth = (deg * Math.PI) / 180;
          eng.emit();
        });
      });

      document.getElementById('btn-autorotate').addEventListener('click', () => {
        eng.state.autoRotate = !eng.state.autoRotate;
        eng.emit();
      });

      // Score Report Modal controls
      document.getElementById('btn-close-modal').addEventListener('click', () => this.closeReport());
      document.getElementById('btn-inspect-modal').addEventListener('click', () => this.closeReport());
      document.getElementById('btn-retry-modal').addEventListener('click', () => {
        if (ns.Audio) ns.Audio.playLeakHiss(false, 0);
        eng.reset();
        this.closeReport();
      });
    }

    renderState(s) {
      // Phase tabs & left panels
      document.querySelectorAll('[data-phase]').forEach((btn) => {
        const p = parseInt(btn.dataset.phase, 10);
        btn.classList.toggle('active', p === s.phase);
      });
      for (let p = 1; p <= 5; p++) {
        const el = document.getElementById(`panel-phase-${p}`);
        if (el) el.classList.toggle('hidden', p !== s.phase);
      }

      // Top toggles
      const modeBtn = document.getElementById('btn-mode-toggle');
      modeBtn.textContent = s.mode === 'guided' ? 'Mod: Latihan' : 'Mod: Ujian';
      modeBtn.classList.toggle('active-amber', s.mode === 'exam');

      const launchModePill = document.getElementById('launch-mode-pill');
      if (launchModePill) {
        launchModePill.textContent = s.mode === 'guided' ? 'Mod: Latihan' : 'Mod: Ujian';
        launchModePill.classList.toggle('active-amber', s.mode === 'exam');
      }

      // Show floating ergonomic Sil-Fos thumb pad during Phase 4 (especially helpful on tablets & AR)
      const touchRodPad = document.getElementById('touch-rod-pad');
      if (touchRodPad) {
        touchRodPad.classList.toggle('hidden', s.phase !== 4);
      }
      this.updateARDepthHUD(s);

      const xrayBtn = document.getElementById('btn-xray-toggle');
      xrayBtn.textContent = s.xrayMode ? 'X-Ray: ON' : 'X-Ray: OFF';
      xrayBtn.classList.toggle('active-cyan', s.xrayMode);

      document.getElementById('btn-sound-toggle').textContent = s.soundEnabled ? 'Audio: ON' : 'Audio: OFF';
      document.getElementById('goggle-overlay').classList.toggle('active', s.goggleTint);

      // Hide guided helpers in Exam mode
      document.getElementById('btn-quick-neutral').classList.toggle('hidden', s.mode === 'exam');
      document.getElementById('guided-temp-box').classList.toggle('hidden', s.mode === 'exam');
      document.getElementById('exam-temp-notice').classList.toggle('hidden', s.mode !== 'exam');

      // Phase 1 PPE cards
      const ppeLabels = {
        goggles: ['Dipakai ✓', 'Belum Dipakai'],
        gloves: ['Dipakai ✓', 'Belum Dipakai'],
        apron: ['Dipakai ✓', 'Belum Dipakai'],
        ventilation: ['Aktif ✓', 'Dimatikan'],
      };
      Object.keys(ppeLabels).forEach((k) => {
        const card = document.getElementById(`ppe-${k}`);
        card.classList.toggle('done', s.ppe[k]);
        card.querySelector('.card-status').textContent = s.ppe[k] ? ppeLabels[k][0] : ppeLabels[k][1];
      });

      // Phase 1 Prep buttons
      const setPrepUI = (btnId, statusId, done, doneTxt, todoTxt) => {
        const b = document.getElementById(btnId);
        b.classList.toggle('success', done);
        document.getElementById(statusId).textContent = done ? doneTxt : todoTxt;
      };
      setPrepUI('prep-deburr', 'status-deburr', s.prep.deburred, 'Selesai ✓', 'Belum');
      setPrepUI('prep-clean', 'status-clean', s.prep.cleaned, 'Bersih ✓', 'Belum');
      setPrepUI('prep-fit', 'status-fit', s.prep.fitted, 'Dipasang ✓', 'Belum');
      setPrepUI('prep-nitrogen', 'status-nitrogen', s.prep.nitrogenPurge, 'AKTIF ✓', 'OFF');

      // Phase 2 Cylinders & Regulators
      const cylO2 = document.getElementById('btn-cyl-o2');
      cylO2.classList.toggle('success', s.gas.o2CylinderOpen);
      document.getElementById('status-cyl-o2').textContent = s.gas.o2CylinderOpen ? 'TERBUKA ✓' : 'TERTUTUP';

      const cylC2 = document.getElementById('btn-cyl-c2');
      cylC2.classList.toggle('success', s.gas.c2h2CylinderOpen);
      document.getElementById('status-cyl-c2').textContent = s.gas.c2h2CylinderOpen ? 'TERBUKA ✓' : 'TERTUTUP';

      document.getElementById('slider-reg-o2').value = s.gas.o2Pressure;
      document.getElementById('val-reg-o2').textContent = `${s.gas.o2Pressure.toFixed(1)} bar`;

      document.getElementById('slider-reg-c2').value = s.gas.c2h2Pressure;
      const regC2El = document.getElementById('val-reg-c2');
      regC2El.textContent = `${s.gas.c2h2Pressure.toFixed(2)} bar`;
      regC2El.style.color = s.gas.c2h2Pressure > 1.0 ? '#ef4444' : '#38bdf8';

      // Phase 3 & 4 Torch Valves
      const c2Pct = Math.round(s.torch.c2h2Valve * 100);
      const o2Pct = Math.round(s.torch.o2Valve * 100);
      document.getElementById('slider-torch-c2').value = c2Pct;
      document.getElementById('slider-torch-o2').value = o2Pct;
      document.getElementById('val-torch-c2').textContent = `${c2Pct}%`;
      document.getElementById('val-torch-o2').textContent = `${o2Pct}%`;
      document.getElementById('slider-p4-c2').value = c2Pct;
      document.getElementById('slider-p4-o2').value = o2Pct;
      document.getElementById('val-p4-valves').textContent = `${c2Pct}% / ${o2Pct}%`;

      // Phase 5 Shutdown & Leak Test status
      document.getElementById('status-close-c2').textContent = s.torch.c2h2Valve <= 0.03 ? 'Tertutup ✓' : `${c2Pct}%`;
      document.getElementById('status-close-o2').textContent = s.torch.o2Valve <= 0.03 ? 'Tertutup ✓' : `${o2Pct}%`;
      document.getElementById('btn-close-c2').classList.toggle('success', s.torch.c2h2Valve <= 0.03);
      document.getElementById('btn-close-o2').classList.toggle('success', s.torch.o2Valve <= 0.03);

      const bothClosed = !s.gas.o2CylinderOpen && !s.gas.c2h2CylinderOpen;
      document.getElementById('btn-close-cylinders').classList.toggle('success', bothClosed);
      document.getElementById('status-close-cyls').textContent = bothClosed ? 'Tertutup ✓' : 'Masih Buka';

      document.getElementById('btn-pressurize').classList.toggle('success', s.leakTest.pressurized);
      document.getElementById('status-pressurize').textContent = s.leakTest.pressurized ? '15 bar ✓' : 'Belum';

      // Auto-rotate button
      const autoBtn = document.getElementById('btn-autorotate');
      autoBtn.textContent = s.autoRotate ? 'Auto-Pusing 360°: ON' : 'Auto-Pusing 360°: OFF';
      autoBtn.classList.toggle('active', s.autoRotate);

      // Flame status pill
      const pill = document.getElementById('pill-flame');
      pill.className = 'status-pill';
      if (!s.torch.lit) {
        pill.classList.add('status-off');
        pill.textContent = 'API PADAM';
      } else if (s.mode === 'exam') {
        pill.classList.add('status-off');
        pill.textContent = 'API HIDUP';
      } else if (s.torch.flameType === 'carburizing') {
        pill.classList.add('status-carb');
        pill.textContent = 'PENGKARBONAN';
      } else if (s.torch.flameType === 'neutral') {
        pill.classList.add('status-neutral');
        pill.textContent = 'NEUTRAL ✓';
      } else {
        pill.classList.add('status-ox');
        pill.textContent = 'PENGOKSIDAAN';
      }

      // Render Alerts Stack (keep max 2 toasts so viewport stays clean)
      const stack = document.getElementById('alert-stack');
      stack.innerHTML = '';
      s.alerts.slice(0, 2).forEach((al) => {
        const div = document.createElement('div');
        div.className = `alert-toast alert-${al.type}`;
        div.textContent = al.msg;
        stack.appendChild(div);
      });
    }

    onFrame(s) {
      const now = performance.now();
      if (now - this.lastHudUpdate < 75) return; // ~13 Hz HUD refresh keeps 3D buttery smooth
      this.lastHudUpdate = now;

      // Update live temperature bar
      const jt = Math.round(this.engine.getJointTempAtTorchAngle());
      const tempEl = document.getElementById('val-joint-temp');
      const barEl = document.getElementById('bar-joint-temp');
      if (tempEl && barEl) {
        tempEl.textContent = `${jt}°C`;
        if (jt >= 645 && jt <= 820) tempEl.style.color = '#4ade80';
        else if (jt > 880) tempEl.style.color = '#ef4444';
        else tempEl.style.color = '#38bdf8';

        const pct = Math.max(0, Math.min(100, ((jt - 26) / 1174) * 100));
        barEl.style.width = `${pct}%`;
      }

      // Update distance slider & rod remaining
      const distSlider = document.getElementById('slider-torch-dist');
      const distVal = document.getElementById('val-torch-dist');
      if (distSlider && distVal) {
        distSlider.value = s.torch.distanceMm.toFixed(1);
        distVal.textContent = `${s.torch.distanceMm.toFixed(1)} mm`;
        distVal.style.color = s.torch.distanceMm < 2.5 ? '#ef4444' : '#38bdf8';
      }

      const rodPct = `${Math.round(s.brazing.rodRemaining)}%`;
      document.getElementById('val-rod-rem').textContent = rodPct;
      document.getElementById('val-rod-hud').textContent = rodPct;

      const stats = this.engine.getJointStats();
      document.getElementById('val-coverage').textContent = `${stats.sealedPercent}%`;

      this.updateARDepthHUD(s);
      this.draw360Ring(s);
    }

    draw360Ring(s) {
      const ctx = this.ringCtx;
      if (!ctx) return;

      const W = this.ringCanvas.width;
      const H = this.ringCanvas.height;
      const cx = W / 2;
      const cy = H / 2;
      const rOut = 66;
      const rIn = 46;
      const g = s.grid;
      const segArc = (Math.PI * 2) / g.NTHETA;

      ctx.clearRect(0, 0, W, H);

      // Draw each of 36 circumferential joint segments
      for (let th = 0; th < g.NTHETA; th++) {
        // Map angle 0 (+Z front) to right/bottom neatly: angle 0 at 3 o'clock, +90 (top) at 12 o'clock
        const a0 = -th * segArc - segArc * 0.5;
        const a1 = a0 - segArc * 0.88;

        const f = g.fillet[th];
        const cap = g.capillary[th];
        const cold = g.coldJoint[th];
        const burn = g.burnThrough[th];
        const integrity = f * 0.45 + cap * 0.55 - burn * 1.2 - cold * 0.45;

        let color = 'rgba(71, 85, 105, 0.55)';
        if (burn > 0.2) color = '#ef4444';
        else if (cold > 0.3 && integrity < 0.58) color = '#f59e0b';
        else if (integrity >= 0.58) color = '#22c55e';
        else if (f > 0.12) color = '#38bdf8';

        ctx.beginPath();
        ctx.arc(cx, cy, rOut, a0, a1, true);
        ctx.arc(cx, cy, rIn, a1, a0, false);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      }

      // Draw current torch aiming pointer marker on ring
      const tAng = -s.torch.angleRad;
      const mx = cx + Math.cos(tAng) * (rOut + 8);
      const my = cy + Math.sin(tAng) * (rOut + 8);
      ctx.beginPath();
      ctx.arc(mx, my, 5, 0, Math.PI * 2);
      ctx.fillStyle = s.torch.lit ? '#f97316' : '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Center coverage text
      const stats = this.engine.getJointStats();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${stats.sealedPercent}%`, cx, cy - 4);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px Segoe UI, sans-serif';
      ctx.fillText('KEDAP 360°', cx, cy + 14);
    }

    openReport() {
      const report = this.engine.computeScoreReport();
      document.getElementById('report-total').textContent = `${report.total}%`;
      document.getElementById('report-grade').textContent = report.grade;

      const s = this.engine.state;
      const leakMsg = s.leakTest.tested
        ? s.leakTest.passed
          ? 'Lulus Ujian Buih Sabun (0 bocor).'
          : `Bocor dikesan pada ${s.leakTest.leakAngles.length} zon.`
        : 'Ujian kebocoran belum dijalankan.';
      document.getElementById('report-summary').textContent = `Liputan 360°: ${report.stats.sealedPercent}% • ${leakMsg}`;

      const list = document.getElementById('report-rubric-list');
      list.innerHTML = '';
      report.breakdown.forEach((item) => {
        const pct = Math.round((item.score / item.max) * 100);
        const row = document.createElement('div');
        row.className = 'rubric-row';
        row.innerHTML = `
          <div class="rubric-head">
            <span>${item.label}</span>
            <strong>${item.score} / ${item.max}</strong>
          </div>
          <div class="rubric-bar">
            <div class="rubric-fill" style="width:${pct}%"></div>
          </div>
        `;
        list.appendChild(row);
      });

      document.getElementById('score-modal').classList.add('open');
    }

    closeReport() {
      document.getElementById('score-modal').classList.remove('open');
    }
  }

  ns.UIController = UIController;
})(window.SilfosSim);
