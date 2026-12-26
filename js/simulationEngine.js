/**
 * Silfosing 3D — Core Physics, Thermal Grid, Capillary Brazing & Scoring Engine
 * Namespace: window.SilfosSim.Engine
 */
window.SilfosSim = window.SilfosSim || {};

(function (ns) {
  'use strict';

  const NX = 48;          // Axial segments along the copper pipe assembly
  const NTHETA = 36;      // Angular segments (10 deg each, full 360 deg)
  const JOINT_IX = 24;    // Center index of the swaged/coupling lap joint
  const AMBIENT_TEMP = 26.0;

  function createInitialState() {
    const gridSize = NX * NTHETA;
    const temp = new Float32Array(gridSize);
    temp.fill(AMBIENT_TEMP);

    return {
      // App mode & phase
      mode: 'guided', // 'guided' | 'exam'
      phase: 1,       // 1: PPE & Prep, 2: Gas Setup, 3: Flame Tuning, 4: Brazing 3D, 5: Shutdown & Leak Test
      soundEnabled: true,
      xrayMode: false,
      goggleTint: false,
      autoRotate: false,

      // Phase 1: PPE & Pipe Prep
      ppe: {
        goggles: false,
        gloves: false,
        apron: false,
        ventilation: false,
      },
      prep: {
        deburred: false,
        cleaned: false,
        fitted: false,       // 0..1 animation target
        fitProgress: 0,      // smooth 3D slide animation
        nitrogenPurge: false,
        autoFitted: false,   // true = dipasang automatik (langkau Fasa 1), tiada markah
        locked: false,       // true = paip sudah dipanaskan, penyediaan tidak boleh diubah lagi
      },

      // PPE yang benar-benar dipakai sepanjang api menyala (null = api belum pernah dinyalakan)
      ppeWhileLit: null,

      // Phase 2: Cylinders & Regulators
      gas: {
        o2CylinderOpen: false,
        c2h2CylinderOpen: false,
        o2Pressure: 0.0,     // bar (target 1.5 - 2.0)
        c2h2Pressure: 0.0,   // bar (target 0.3 - 0.5, DANGER > 1.0)
        c2h2OverpressureTriggered: false,
        // Tekanan kerja terakhir semasa api menyala (kekal selepas silinder ditutup, untuk skor)
        workO2Pressure: null,
        workC2h2Pressure: null,
      },

      // Phase 3: Torch Valves & Flame
      torch: {
        o2Valve: 0.0,        // 0..1
        c2h2Valve: 0.0,      // 0..1
        lit: false,
        flameType: 'off',    // 'off' | 'carburizing' | 'neutral' | 'oxidizing'
        flamePower: 0.0,     // 0..1
        flameQuality: 0.0,   // 0..1 (1 = perfect neutral)
        innerConeLen: 0.0,
        outerFlameLen: 0.0,
        featherLen: 0.0,
        usedBadLighter: false,
        reachedNeutral: false,
        // 3D Positioning relative to pipe
        axialPos: 0.0,       // -1.6 to +1.6 meters-scaled units (0 = joint)
        angleRad: 0.0,       // 0..2PI around pipe circumference
        distanceMm: 6.5,     // 1.0 to 25.0 mm (optimal 3.5 - 7.5 mm)
        cameraAzimuth: 0.0,  // User camera orbit around pipe axis
        cameraPitch: 0.32,
      },

      // Phase 4: Brazing & Rod Feeding
      brazing: {
        rodFeeding: false,
        rodRemaining: 100.0, // %
        rodMeltingNow: false,
        coldTapNow: false,
        burnThroughNow: false,
        backfireTimer: 0.0,
        backfireCount: 0,
        overheatEvents: 0,
        neutralTimeSec: 0,
        totalHeatTimeSec: 0,
        purgeTimeSec: 0,
      },

      // Thermal & Surface Arrays
      grid: {
        NX,
        NTHETA,
        JOINT_IX,
        temp,
        nextTemp: new Float32Array(gridSize),
        oxidation: new Float32Array(gridSize), // 0..1 (soot/oxide)
        soot: new Float32Array(gridSize),      // 0..1 (carbon soot from carburizing)
        // Per-angle 360-degree joint arrays
        fillet: new Float32Array(NTHETA),         // 0..1 external fillet height
        capillary: new Float32Array(NTHETA),      // 0..1 internal capillary penetration
        coldJoint: new Float32Array(NTHETA),      // 0..1 balling/cold lap defect
        burnThrough: new Float32Array(NTHETA),    // 0..1 melted hole defect
      },

      // Phase 5: Shutdown SOP & Leak Test
      shutdown: {
        c2h2ClosedFirst: null, // true = correct, false = backfire violation
        flameExtinguished: false,
        cylindersClosed: false,
        wrongOrderPenalty: false,
      },
      leakTest: {
        pressurized: false,
        soapSprayed: false,
        tested: false,
        passed: false,
        leakAngles: [],       // indices 0..NTHETA-1 that leak
        coveragePercent: 0,
      },

      // Diagnostics & Event Log
      alerts: [],             // { id, type: 'info'|'warn'|'danger'|'success', msg, time }
      eventLog: [],
      alertCounter: 0,
      lastBackfireMsgTime: 0,
      lastColdMsgTime: 0,
      lastBurnMsgTime: 0,
    };
  }

  class SimulationEngine {
    constructor() {
      this.state = createInitialState();
      this.listeners = new Set();
      this.simTime = 0;
    }

    reset(mode) {
      const keepSound = this.state.soundEnabled;
      const keepMode = mode || this.state.mode;
      this.state = createInitialState();
      this.state.soundEnabled = keepSound;
      this.state.mode = keepMode;
      this.simTime = 0;
      this.addAlert('info', 'Simulasi telah ditetapkan semula. Mulakan dengan Fasa 1: Keselamatan PPE & Penyediaan Paip.');
      this.emit();
    }

    subscribe(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    emit() {
      this.listeners.forEach((fn) => fn(this.state));
    }

    addAlert(type, msg) {
      const s = this.state;
      s.alertCounter += 1;
      const entry = { id: s.alertCounter, type, msg, time: this.simTime };
      s.alerts.unshift(entry);
      if (s.alerts.length > 4) s.alerts.pop();
      s.eventLog.push({ type, msg, phase: s.phase, time: Math.round(this.simTime) });
      this.emit();
    }

    setMode(mode) {
      this.state.mode = mode;
      this.addAlert(
        'info',
        mode === 'exam'
          ? 'Mod Ujian diaktifkan — Petunjuk suhu dan label api disembunyikan.'
          : 'Mod Latihan diaktifkan — Panduan visual dan bacaan suhu dipaparkan.'
      );
      this.emit();
    }

    setPhase(targetPhase) {
      const s = this.state;
      if (targetPhase < 1 || targetPhase > 5) return;

      // Soft guidance warnings if skipping safety steps
      if (targetPhase >= 2 && (!s.ppe.goggles || !s.ppe.gloves || !s.ppe.apron || !s.ppe.ventilation)) {
        this.addAlert('warn', 'Amaran Keselamatan: PPE belum lengkap! Markah keselamatan akan terjejas.');
      }
      if (targetPhase >= 4 && !s.prep.fitted) {
        s.prep.fitted = true;
        s.prep.autoFitted = true;
        s.prep.fitProgress = 1;
        this.addAlert('warn', 'Paip disambungkan secara automatik, tetapi pastikan penyediaan paip dilengkapkan untuk skor penuh.');
      }
      if (targetPhase === 4 && !s.torch.lit) {
        this.addAlert('warn', 'Nyalakan dan laraskan api Neutral terlebih dahulu sebelum menyilfos.');
      }

      s.phase = targetPhase;
      this.emit();
    }

    // --- Phase 1 Actions ---
    togglePPE(key) {
      const s = this.state;
      if (!(key in s.ppe)) return;
      s.ppe[key] = !s.ppe[key];
      if (key === 'goggles') {
        s.goggleTint = s.ppe.goggles;
      }
      if (s.ppe.goggles && s.ppe.gloves && s.ppe.apron && s.ppe.ventilation) {
        this.addAlert('success', 'Semua kelengkapan PPE & pengudaraan lengkap!');
      }
      this.emit();
    }

    performPrep(action) {
      const s = this.state;
      // Penyediaan mesti dibuat sebelum paip dipanaskan
      const alreadyDone = { deburr: s.prep.deburred, clean: s.prep.cleaned, fit: s.prep.fitted && !s.prep.autoFitted }[action];
      if (s.prep.locked && action !== 'nitrogen') {
        if (!alreadyDone) {
          this.addAlert('warn', 'Paip sudah dipanaskan — penyediaan mesti dibuat SEBELUM pemanasan. Tekan Reset untuk mula semula.');
        }
        return;
      }
      if (action === 'deburr') {
        s.prep.deburred = true;
        this.addAlert('success', 'Gerigis dalaman paip telah dikikis (Deburring selesai).');
      } else if (action === 'clean') {
        s.prep.cleaned = true;
        // Clear initial surface oxidation visuals
        s.grid.oxidation.fill(0);
        this.addAlert('success', 'Lapisan oksida digosok bersih — permukaan kuprum kini berkilat untuk tindakan kapilari optimum.');
      } else if (action === 'fit') {
        s.prep.fitted = true;
        s.prep.autoFitted = false;
        this.addAlert('success', 'Sambungan paip kuprum dipasang rapat dengan kelegaan kapilari (~0.1 mm).');
      } else if (action === 'nitrogen') {
        s.prep.nitrogenPurge = !s.prep.nitrogenPurge;
        this.addAlert(
          'info',
          s.prep.nitrogenPurge
            ? 'Aliran Nitrogen Kering diaktifkan — mencegah pembentukan kerak oksida dalaman.'
            : 'Aliran Nitrogen dimatikan.'
        );
      }
      this.emit();
    }

    // --- Phase 2 & 3 Actions ---
    toggleCylinder(gasType) {
      const s = this.state;
      if (gasType === 'o2') {
        s.gas.o2CylinderOpen = !s.gas.o2CylinderOpen;
        if (!s.gas.o2CylinderOpen) {
          s.gas.o2Pressure = 0;
          if (s.phase === 5 && s.shutdown.flameExtinguished && !s.gas.c2h2CylinderOpen) {
            s.shutdown.cylindersClosed = true;
            this.addAlert('success', 'Kedua-dua injap silinder telah ditutup dengan selamat.');
          }
        }
      } else if (gasType === 'c2h2') {
        s.gas.c2h2CylinderOpen = !s.gas.c2h2CylinderOpen;
        if (!s.gas.c2h2CylinderOpen) {
          s.gas.c2h2Pressure = 0;
          if (s.torch.lit) {
            s.torch.lit = false;
            s.shutdown.flameExtinguished = true;
          }
          if (s.phase === 5 && s.shutdown.flameExtinguished && !s.gas.o2CylinderOpen) {
            s.shutdown.cylindersClosed = true;
            this.addAlert('success', 'Kedua-dua injap silinder telah ditutup dengan selamat.');
          }
        }
      }
      this.updateFlameProperties();
      this.emit();
    }

    setRegulatorPressure(gasType, value) {
      const s = this.state;
      if (gasType === 'o2') {
        if (!s.gas.o2CylinderOpen) {
          this.addAlert('warn', 'Buka injap silinder Oksigen (O2) dahulu sebelum melaras regulator.');
          return;
        }
        s.gas.o2Pressure = Math.max(0, Math.min(3.5, value));
      } else if (gasType === 'c2h2') {
        if (!s.gas.c2h2CylinderOpen) {
          this.addAlert('warn', 'Buka injap silinder Asetilena (C2H2) dahulu sebelum melaras regulator.');
          return;
        }
        s.gas.c2h2Pressure = Math.max(0, Math.min(1.5, value));
        if (s.gas.c2h2Pressure > 1.0 && !s.gas.c2h2OverpressureTriggered) {
          s.gas.c2h2OverpressureTriggered = true;
          this.addAlert('danger', 'BAHAYA! Tekanan Asetilena melebihi 1.0 bar boleh menyebabkan gas tidak stabil & meletup! Turunkan ke 0.3–0.5 bar.');
        }
      }
      this.updateFlameProperties();
      this.emit();
    }

    setTorchValve(gasType, value) {
      const s = this.state;
      const clamped = Math.max(0, Math.min(1, value));
      const prevO2 = s.torch.o2Valve;
      const prevC2H2 = s.torch.c2h2Valve;

      if (gasType === 'o2') {
        s.torch.o2Valve = clamped;
      } else {
        s.torch.c2h2Valve = clamped;
      }

      // Check shutdown SOP order when extinguishing a lit torch
      if (s.torch.lit) {
        if (gasType === 'c2h2' && clamped <= 0.03 && prevC2H2 > 0.03) {
          s.torch.lit = false;
          s.shutdown.flameExtinguished = true;
          if (s.shutdown.c2h2ClosedFirst === null && prevO2 > 0.05) {
            s.shutdown.c2h2ClosedFirst = true;
            this.addAlert('success', 'SOP Tepat! Injap Asetilena ditutup dahulu sebelum Oksigen — api padam tanpa letupan.');
          }
        } else if (gasType === 'o2' && clamped <= 0.03 && prevO2 > 0.1 && s.torch.c2h2Valve > 0.1 && s.phase === 5) {
          // User tried to close O2 first during shutdown
          if (s.shutdown.c2h2ClosedFirst === null) {
            s.shutdown.c2h2ClosedFirst = false;
            s.shutdown.wrongOrderPenalty = true;
            s.brazing.backfireCount += 1;
            s.brazing.backfireTimer = 0.6;
            this.addAlert('danger', 'KESILAPAN SOP! Menutup Oksigen dahulu menyebabkan letupan balik (backfire) & asap hitam! Tutup Asetilena dahulu.');
            if (ns.Audio) ns.Audio.playBackfire();
          }
        }
      }

      this.updateFlameProperties();
      this.emit();
    }

    igniteTorch(withSparkLighter) {
      const s = this.state;
      if (!withSparkLighter) {
        s.torch.usedBadLighter = true;
        this.addAlert('danger', 'TIDAK SELAMAT! Jangan sekali-kali guna pemetik api biasa (plastik/butana) untuk menyalakan sumpitan api. Gunakan Pemetik Api Percikan (Spark Lighter)!');
        this.emit();
        return false;
      }

      if (ns.Audio) ns.Audio.playSpark();

      if (!s.gas.c2h2CylinderOpen || s.gas.c2h2Pressure < 0.15) {
        this.addAlert('warn', 'Tiada gas Asetilena mengalir! Buka silinder C2H2 dan set tekanan regulator (0.3–0.5 bar).');
        return false;
      }
      if (s.torch.c2h2Valve < 0.12) {
        this.addAlert('warn', 'Buka injap Asetilena pada pemegang sumpitan sedikit (sekitar 20–40%) sebelum memetik spark lighter.');
        return false;
      }
      if (s.torch.o2Valve > 0.35) {
        this.addAlert('warn', 'Injap Oksigen terlalu tinggi semasa menyalakan api! Tutup Oksigen dahulu, nyalakan Asetilena sahaja.');
        return false;
      }

      s.torch.lit = true;
      this.onTorchLit();
      if (ns.Audio) ns.Audio.playIgnite();
      this.updateFlameProperties();
      this.addAlert('success', 'Sumpitan api berjaya dinyalakan! Kini laraskan injap O2 dan C2H2 untuk mencapai Api Neutral.');
      this.emit();
      return true;
    }

    // Api baru dinyalakan: turutan penutupan yang betul mesti dibuktikan semula
    onTorchLit() {
      const sd = this.state.shutdown;
      sd.flameExtinguished = false;
      sd.cylindersClosed = false;
      if (sd.c2h2ClosedFirst === true) sd.c2h2ClosedFirst = null;
    }

    quickNeutralSetup() {
      // Helpful preset button in Guided mode for quick testing or learning reference
      const s = this.state;
      s.gas.o2CylinderOpen = true;
      s.gas.c2h2CylinderOpen = true;
      s.gas.o2Pressure = 1.8;
      s.gas.c2h2Pressure = 0.4;
      s.torch.c2h2Valve = 0.65;
      s.torch.o2Valve = 0.65;
      s.torch.lit = true;
      this.onTorchLit();
      this.updateFlameProperties();
      if (ns.Audio) ns.Audio.playIgnite();
      this.addAlert('info', 'Pelarasan pantas Api Neutral (Mod Latihan) digunakan.');
      this.emit();
    }

    updateFlameProperties() {
      const s = this.state;
      const t = s.torch;

      if (!t.lit || !s.gas.c2h2CylinderOpen || s.gas.c2h2Pressure < 0.1 || t.c2h2Valve < 0.04) {
        t.lit = false;
        t.flameType = 'off';
        t.flamePower = 0;
        t.flameQuality = 0;
        t.innerConeLen = 0;
        t.outerFlameLen = 0;
        t.featherLen = 0;
        return;
      }

      if (s.phase <= 4 && s.gas.o2CylinderOpen) {
        s.gas.workO2Pressure = s.gas.o2Pressure;
        s.gas.workC2h2Pressure = s.gas.c2h2Pressure;
      }

      // Effective gas flow combines regulator pressure and torch valve
      const c2h2Flow = t.c2h2Valve * Math.min(1.5, s.gas.c2h2Pressure / 0.4);
      const o2Flow = s.gas.o2CylinderOpen ? t.o2Valve * Math.min(1.5, s.gas.o2Pressure / 1.8) : 0;
      const ratio = c2h2Flow > 0.01 ? o2Flow / c2h2Flow : 0;

      // Classify flame by O2 : C2H2 effective ratio (optimal ~ 0.90 to 1.12)
      const idealRatio = 1.0;
      const deviation = Math.abs(ratio - idealRatio);

      if (ratio < 0.85) {
        t.flameType = 'carburizing';
        t.flameQuality = Math.max(0.15, 1.0 - (0.85 - ratio) * 1.1);
        t.innerConeLen = 0.22 + c2h2Flow * 0.25;
        t.featherLen = (0.88 - ratio) * 0.65 * Math.max(0.4, c2h2Flow);
        t.outerFlameLen = 0.9 + c2h2Flow * 0.75;
      } else if (ratio <= 1.15) {
        t.flameType = 'neutral';
        t.flameQuality = Math.max(0.85, 1.0 - deviation * 1.0);
        t.innerConeLen = 0.25 + c2h2Flow * 0.22;
        t.featherLen = Math.max(0, (1.02 - ratio) * 0.12);
        t.outerFlameLen = 0.8 + c2h2Flow * 0.55;
        if (!t.reachedNeutral && c2h2Flow > 0.25) {
          t.reachedNeutral = true;
          this.addAlert('success', 'Api Neutral tercapai! Kon dalaman biru tajam dan stabil — sedia untuk Fasa 4: Silfosing.');
        }
      } else {
        t.flameType = 'oxidizing';
        t.flameQuality = Math.max(0.25, 1.0 - (ratio - 1.15) * 0.9);
        t.innerConeLen = Math.max(0.12, (0.24 + c2h2Flow * 0.16) / Math.min(2.0, ratio));
        t.featherLen = 0;
        t.outerFlameLen = Math.max(0.45, (0.75 + c2h2Flow * 0.4) / Math.min(1.8, ratio * 0.85));
      }

      t.flamePower = Math.min(1.25, (c2h2Flow + o2Flow) * 0.55);
    }

    // --- Phase 5: Leak Test ---
    pressurizeNitrogenTest() {
      const s = this.state;
      if (s.torch.lit) {
        this.addAlert('danger', 'Padamkan sumpitan api terlebih dahulu sebelum menjalankan ujian tekanan kebocoran!');
        return;
      }
      s.leakTest.pressurized = true;
      this.addAlert('info', 'Paip diberi tekanan Nitrogen kering 15 bar. Sekarang semburkan air sabun pada sambungan.');
      this.emit();
    }

    spraySoapSolution() {
      const s = this.state;
      if (!s.leakTest.pressurized) {
        this.addAlert('warn', 'Suntik tekanan Nitrogen (15 bar) dahulu sebelum menyembur air sabun.');
        return;
      }
      if (ns.Audio) ns.Audio.playSpray();

      s.leakTest.soapSprayed = true;
      s.leakTest.tested = true;

      const leakAngles = [];
      let sealedCount = 0;
      for (let th = 0; th < NTHETA; th++) {
        const f = s.grid.fillet[th];
        const cap = s.grid.capillary[th];
        const burn = s.grid.burnThrough[th];
        const cold = s.grid.coldJoint[th];

        const integrity = (f * 0.45 + cap * 0.55) - burn * 1.2 - cold * 0.45;
        if (integrity >= 0.58) {
          sealedCount += 1;
        } else {
          leakAngles.push(th);
        }
      }

      s.leakTest.leakAngles = leakAngles;
      s.leakTest.coveragePercent = Math.round((sealedCount / NTHETA) * 100);
      s.leakTest.passed = leakAngles.length === 0;

      if (s.leakTest.passed) {
        this.addAlert('success', 'LULUS UJIAN KEBOCORAN! 0 kebocoran dikesan — sambungan silfosing 360° kedap udara sempurna!');
        if (ns.Audio) ns.Audio.playLeakHiss(false, 0);
      } else {
        this.addAlert(
          'danger',
          `KEBOCORAN DIKESAN pada ${leakAngles.length} zon (${s.leakTest.coveragePercent}% kedap)! Perhatikan buih sabun 3D yang keluar dari titik bocor.`
        );
        if (ns.Audio) ns.Audio.playLeakHiss(true, Math.min(1, leakAngles.length / 12));
      }
      this.emit();
    }

    // --- Real-Time 60 FPS Simulation Step ---
    step(dt) {
      const clampedDt = Math.min(0.05, dt);
      this.simTime += clampedDt;
      const s = this.state;
      const g = s.grid;
      const t = s.torch;
      const b = s.brazing;

      // Smooth pipe fit-up animation
      const fitTarget = s.prep.fitted ? 1.0 : 0.0;
      s.prep.fitProgress += (fitTarget - s.prep.fitProgress) * Math.min(1, clampedDt * 6.0);

      // Auto-rotate camera if enabled
      if (s.autoRotate) {
        t.cameraAzimuth = (t.cameraAzimuth + clampedDt * 0.55) % (Math.PI * 2);
      }

      // Decrement backfire visual timer
      if (b.backfireTimer > 0) {
        b.backfireTimer = Math.max(0, b.backfireTimer - clampedDt);
      }

      // Reset instantaneous brazing flags
      b.rodMeltingNow = false;
      b.coldTapNow = false;
      b.burnThroughNow = false;

      // Determine torch hit index on the pipe grid
      // Axial pipe spans -1.8 to +1.8 in local coordinates -> map to 0..NX-1
      const normX = (t.axialPos + 1.8) / 3.6;
      const torchIx = normX * (NX - 1);
      const normTheta = (((t.angleRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
      const torchIth = normTheta * NTHETA;

      // Check backfire condition (nozzle tip dangerously close to pipe while lit in Phase 4)
      if (s.phase === 4 && t.lit && t.distanceMm < 2.3 && Math.abs(t.axialPos) < 1.7) {
        if (this.simTime - s.lastBackfireMsgTime > 2.2) {
          s.lastBackfireMsgTime = this.simTime;
          b.backfireCount += 1;
          b.backfireTimer = 0.55;
          if (ns.Audio) ns.Audio.playBackfire();
          this.addAlert('danger', 'BACKFIRE! Muncung api terlalu rapat dengan paip (< 2.5 mm). Jauhkan ke 4–6 mm menggunakan skrol tetikus.');
        }
      }

      // PPE dikira hanya jika dipakai sepanjang api menyala
      if (t.lit) {
        if (!s.ppeWhileLit) s.ppeWhileLit = { ...s.ppe };
        Object.keys(s.ppe).forEach((k) => {
          if (!s.ppe[k]) s.ppeWhileLit[k] = false;
        });
      }

      // 1. Heat Input from Flame (active when lit and in Phase 4)
      let flameEfficiency = 0;
      if (t.lit && s.phase === 4) {
        // Optimal distance around 4.5 - 6.5 mm
        const distFactor = Math.exp(-Math.pow((t.distanceMm - 5.2) / 7.5, 2));
        if (t.flameType === 'neutral') {
          flameEfficiency = 1.0 * distFactor * Math.max(0.35, t.flamePower);
          b.neutralTimeSec += clampedDt;
        } else if (t.flameType === 'oxidizing') {
          // Oxidizing is hot & concentrated but damages copper
          flameEfficiency = 1.18 * distFactor * Math.max(0.35, t.flamePower);
        } else {
          // Carburizing is cooler and sooty
          flameEfficiency = 0.52 * distFactor * Math.max(0.35, t.flamePower);
        }
        b.totalHeatTimeSec += clampedDt;
        if (s.prep.nitrogenPurge) b.purgeTimeSec += clampedDt;
        if (b.totalHeatTimeSec > 1) s.prep.locked = true;
      }

      // 2. 2D Thermal Diffusion + Cooling + Flame Heating across NX x NTHETA grid
      const temp = g.temp;
      const next = g.nextTemp;
      const kAxial = 3.2 * clampedDt;    // Copper has high thermal conductivity!
      const kAng = 2.6 * clampedDt;      // Wrap-around circumferential conduction
      const coolCoeff = 0.085 * clampedDt;
      const radCoeff = 1.2e-10 * clampedDt; // Stefan-Boltzmann radiative cooling at high T

      for (let ix = 0; ix < NX; ix++) {
        const ixL = ix > 0 ? ix - 1 : 0;
        const ixR = ix < NX - 1 ? ix + 1 : NX - 1;
        const dx = ix - torchIx;

        for (let th = 0; th < NTHETA; th++) {
          const idx = ix * NTHETA + th;
          const T = temp[idx];

          const thPrev = (th + NTHETA - 1) % NTHETA;
          const thNext = (th + 1) % NTHETA;

          // Laplacians
          const lapAxial = temp[ixL * NTHETA + th] + temp[ixR * NTHETA + th] - 2 * T;
          const lapAng = temp[ix * NTHETA + thPrev] + temp[ix * NTHETA + thNext] - 2 * T;

          // Cooling (convective + radiative)
          const dTcool = (T - AMBIENT_TEMP) * coolCoeff + Math.pow(Math.max(0, T - AMBIENT_TEMP), 3) * radCoeff;

          // Flame Gaussian heat spot
          let dTheat = 0;
          if (flameEfficiency > 0.001) {
            let dTh = Math.abs(th - torchIth);
            if (dTh > NTHETA / 2) dTh = NTHETA - dTh;
            const sigmaX = t.flameType === 'oxidizing' ? 2.6 : 3.8;
            const sigmaTh = t.flameType === 'oxidizing' ? 2.2 : 3.2;
            const spot = Math.exp(-(dx * dx) / (2 * sigmaX * sigmaX) - (dTh * dTh) / (2 * sigmaTh * sigmaTh));

            // Peak heating rate (~275 degC/sec at center of neutral flame -> hits 700C in ~3.5-4.5s)
            dTheat = 320.0 * flameEfficiency * spot * clampedDt;

            // Soot & Oxidation accumulation
            if (spot > 0.25) {
              if (t.flameType === 'carburizing') {
                g.soot[idx] = Math.min(1.0, g.soot[idx] + 0.14 * spot * clampedDt);
              } else if (t.flameType === 'oxidizing') {
                g.oxidation[idx] = Math.min(1.0, g.oxidation[idx] + 0.22 * spot * clampedDt);
              } else if (T > 420) {
                g.oxidation[idx] = Math.min(0.65, g.oxidation[idx] + 0.03 * spot * clampedDt);
              }
            }
          }

          let newT = T + kAxial * lapAxial + kAng * lapAng + dTheat - dTcool;
          if (newT < AMBIENT_TEMP) newT = AMBIENT_TEMP;
          if (newT > 1200) newT = 1200;
          next[idx] = newT;

          // Check burn-through on excessive overheating (> 1060C near joint)
          if (newT > 1060 && Math.abs(ix - JOINT_IX) <= 3) {
            g.burnThrough[th] = Math.min(1.0, g.burnThrough[th] + 0.55 * clampedDt);
            b.burnThroughNow = true;
            if (this.simTime - s.lastBurnMsgTime > 2.5) {
              s.lastBurnMsgTime = this.simTime;
              b.overheatEvents += 1;
              this.addAlert('danger', 'TERLALU PANAS (>1060°C)! Paip kuprum mula cair/berlubang (burn-through). Alihkan api serta-merta!');
            }
          }
        }
      }

      // Swap buffers
      g.temp.set(next);

      // 3. Sil-Fos Rod Feeding & Capillary Action Simulation
      if (s.phase === 4 && b.rodFeeding && b.rodRemaining > 0.5) {
        const distToJoint = Math.abs(t.axialPos);
        const targetTh = Math.round(torchIth) % NTHETA;
        const jointTemp = g.temp[JOINT_IX * NTHETA + targetTh];

        if (distToJoint < 0.42) {
          if (jointTemp >= 630 && jointTemp <= 980) {
            // OPTIMAL CAPILLARY BRAZING WINDOW!
            const cleanFactor = s.prep.cleaned ? 1.0 : 0.45;
            const sootPenalty = 1.0 - g.soot[JOINT_IX * NTHETA + targetTh] * 0.5;
            const tempOptimal = 1.0 - Math.min(0.35, Math.abs(jointTemp - 720) / 400);
            const flowRate = 0.85 * cleanFactor * sootPenalty * tempOptimal * clampedDt;

            // Capillary pulls alloy smoothly into target angle AND spreads to warm neighboring angles
            const neighbors = [
              { off: 0, w: 1.0 },
              { off: -1, w: 0.65 },
              { off: 1, w: 0.65 },
              { off: -2, w: 0.25 },
              { off: 2, w: 0.25 },
            ];
            for (let i = 0; i < neighbors.length; i++) {
              const a = (targetTh + neighbors[i].off + NTHETA) % NTHETA;
              const nTemp = g.temp[JOINT_IX * NTHETA + a];
              if (nTemp >= 580) {
                g.fillet[a] = Math.min(1.0, g.fillet[a] + flowRate * neighbors[i].w);
                g.capillary[a] = Math.min(1.0, g.capillary[a] + flowRate * 1.15 * neighbors[i].w);
                // Smooth heat also slightly repairs mild cold joints if reflowed properly
                if (g.coldJoint[a] > 0) {
                  g.coldJoint[a] = Math.max(0, g.coldJoint[a] - flowRate * 0.4 * neighbors[i].w);
                }
              }
            }

            b.rodRemaining = Math.max(0, b.rodRemaining - 3.6 * clampedDt);
            b.rodMeltingNow = true;
          } else if (jointTemp < 630) {
            // Pipe too cold -> Cold joint / Balling!
            b.coldTapNow = true;
            g.coldJoint[targetTh] = Math.min(1.0, g.coldJoint[targetTh] + 0.5 * clampedDt);
            b.rodRemaining = Math.max(0, b.rodRemaining - 1.2 * clampedDt);
            if (this.simTime - s.lastColdMsgTime > 2.4) {
              s.lastColdMsgTime = this.simTime;
              this.addAlert('warn', 'Paip belum cukup panas (<645°C)! Panaskan paip sehingga merah ceri sebelum menyuap rod Sil-Fos (elak ketulan sejuk).');
            }
          }
        }
      }

      // 4. Molten Capillary Surface-Tension Leveling (liquid Sil-Fos flows & smooths along heated seam)
      for (let th = 0; th < NTHETA; th++) {
        const T = g.temp[JOINT_IX * NTHETA + th];
        if (T >= 635 && g.fillet[th] > 0.05) {
          const prev = (th + NTHETA - 1) % NTHETA;
          const nextTh = (th + 1) % NTHETA;
          const avgF = (g.fillet[prev] + g.fillet[nextTh]) * 0.5;
          const avgC = (g.capillary[prev] + g.capillary[nextTh]) * 0.5;
          const flowK = Math.min(0.45, ((T - 635) / 220) * 1.4) * clampedDt;
          g.fillet[th] += (avgF - g.fillet[th]) * flowK;
          g.capillary[th] += (avgC - g.capillary[th]) * flowK * 1.2;
          // Reheating a cold joint above melting temp smoothly reflows it
          if (g.coldJoint[th] > 0) {
            g.coldJoint[th] = Math.max(0, g.coldJoint[th] - flowK * 0.6);
          }
        }
      }

      // Sync continuous audio
      if (ns.Audio) {
        ns.Audio.updateTorchAudio(s);
      }
    }

    // Helper: Get current temperature right under the torch tip
    getLocalTemp() {
      const s = this.state;
      const normX = Math.max(0, Math.min(1, (s.torch.axialPos + 1.8) / 3.6));
      const ix = Math.round(normX * (NX - 1));
      const normTheta = (((s.torch.angleRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
      const th = Math.round(normTheta * NTHETA) % NTHETA;
      return s.grid.temp[ix * NTHETA + th];
    }

    // Helper: Get joint temperature at current torch angle
    getJointTempAtTorchAngle() {
      const s = this.state;
      const normTheta = (((s.torch.angleRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
      const th = Math.round(normTheta * NTHETA) % NTHETA;
      return s.grid.temp[JOINT_IX * NTHETA + th];
    }

    // Helper: Overall joint coverage (0..100%)
    getJointStats() {
      const g = this.state.grid;
      let sealed = 0;
      let totalFillet = 0;
      let coldCount = 0;
      let burnCount = 0;

      for (let th = 0; th < NTHETA; th++) {
        const integrity = (g.fillet[th] * 0.45 + g.capillary[th] * 0.55) - g.burnThrough[th] * 1.2 - g.coldJoint[th] * 0.45;
        if (integrity >= 0.58) sealed++;
        totalFillet += g.fillet[th];
        if (g.coldJoint[th] > 0.25) coldCount++;
        if (g.burnThrough[th] > 0.15) burnCount++;
      }

      return {
        sealedPercent: Math.round((sealed / NTHETA) * 100),
        avgFillet: Math.round((totalFillet / NTHETA) * 100),
        coldCount,
        burnCount,
      };
    }

    // Automated 5-Category Rubric Calculation (Total 100 pts)
    computeScoreReport() {
      const s = this.state;
      const stats = this.getJointStats();

      // 1. Keselamatan & PPE (15%)
      let ppePts = 0;
      const ppe = s.ppeWhileLit || s.ppe;
      if (ppe.goggles) ppePts += 3;
      if (ppe.gloves) ppePts += 3;
      if (ppe.apron) ppePts += 3;
      if (ppe.ventilation) ppePts += 3;
      ppePts += 3; // Base safe operation bonus
      if (s.gas.c2h2OverpressureTriggered) ppePts -= 4;
      if (s.torch.usedBadLighter) ppePts -= 5;
      ppePts -= Math.min(6, s.brazing.backfireCount * 2);
      ppePts = Math.max(0, Math.min(15, ppePts));

      // 2. Persediaan Paip (15%)
      let prepPts = 0;
      if (s.prep.deburred) prepPts += 4;
      if (s.prep.cleaned) prepPts += 5;
      if (s.prep.fitted && !s.prep.autoFitted) prepPts += 4;
      // Nitrogen mesti mengalir semasa pemanasan (sekurang-kurangnya 80% masa)
      const purged = s.brazing.totalHeatTimeSec > 1
        ? s.brazing.purgeTimeSec / s.brazing.totalHeatTimeSec >= 0.8
        : s.prep.nitrogenPurge;
      if (purged) prepPts += 2; // Bonus best practice
      prepPts = Math.min(15, prepPts);

      // 3. Pelarasan Api (15%)
      let flamePts = 0;
      // Guna tekanan semasa api menyala, bukan tekanan selepas silinder ditutup (0 bar)
      const worked = s.gas.workO2Pressure !== null;
      const o2P = worked ? s.gas.workO2Pressure : s.gas.o2Pressure;
      const c2P = worked ? s.gas.workC2h2Pressure : s.gas.c2h2Pressure;
      if (o2P >= 1.3 && o2P <= 2.3) flamePts += 3;
      else if (worked || s.gas.o2CylinderOpen) flamePts += 1;
      if (c2P >= 0.25 && c2P <= 0.65) flamePts += 3;
      else if (worked || s.gas.c2h2CylinderOpen) flamePts += 1;
      if (s.torch.reachedNeutral) flamePts += 5;
      if (s.brazing.totalHeatTimeSec > 1) {
        const neutralRatio = s.brazing.neutralTimeSec / s.brazing.totalHeatTimeSec;
        flamePts += Math.round(neutralRatio * 4);
      }
      flamePts = Math.max(0, Math.min(15, flamePts));

      // 4. Teknik Silfosing & Kualiti Kumai (35%)
      let brazePts = Math.round((stats.sealedPercent / 100) * 35);
      brazePts -= Math.min(10, stats.coldCount * 2);
      brazePts -= Math.min(18, stats.burnCount * 5);
      brazePts = Math.max(0, Math.min(35, brazePts));

      // 5. Penutupan SOP & Ujian Kebocoran (20%)
      let sopPts = 0;
      if (s.shutdown.flameExtinguished) sopPts += 4;
      if (s.shutdown.c2h2ClosedFirst === true) sopPts += 4;
      if (s.shutdown.cylindersClosed) sopPts += 2;
      if (s.leakTest.tested) {
        sopPts += s.leakTest.passed ? 10 : Math.round((s.leakTest.coveragePercent / 100) * 6);
      }
      sopPts = Math.max(0, Math.min(20, sopPts));

      const total = ppePts + prepPts + flamePts + brazePts + sopPts;
      let grade = 'F (Perlu Latihan Semula)';
      if (total >= 90) grade = 'A+ (Cemerlang — Tahap Industri)';
      else if (total >= 80) grade = 'A (Sangat Baik)';
      else if (total >= 70) grade = 'B (Baik)';
      else if (total >= 55) grade = 'C (Memuaskan)';
      else if (total >= 40) grade = 'D (Lemah)';

      // Sambungan bocor atau belum diuji tidak boleh lulus, walau setinggi mana markahnya
      if (!s.leakTest.tested) grade = 'BELUM LENGKAP (Jalankan ujian kebocoran)';
      else if (!s.leakTest.passed) grade = 'TIDAK LULUS (Sambungan bocor)';

      return {
        total,
        grade,
        breakdown: [
          { label: 'Keselamatan & PPE', score: ppePts, max: 15 },
          { label: 'Persediaan Paip Kuprum', score: prepPts, max: 15 },
          { label: 'Pelarasan Gas & Api Neutral', score: flamePts, max: 15 },
          { label: 'Teknik Silfosing & Kapilari 360°', score: brazePts, max: 35 },
          { label: 'Penutupan SOP & Ujian Kebocoran', score: sopPts, max: 20 },
        ],
        stats,
      };
    }
  }

  ns.Engine = new SimulationEngine();
})(window.SilfosSim);
