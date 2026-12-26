/**
 * Silfosing 3D — Application Entrypoint
 */
(function () {
  'use strict';

  function boot() {
    const viewport = document.getElementById('viewport-3d');

    if (typeof window.THREE === 'undefined') {
      viewport.innerHTML =
        '<div style="display:grid;place-items:center;height:100%;padding:24px;text-align:center;color:#fca5a5;">' +
        '<div><h2>Gagal Memuatkan Enjin 3D (Three.js)</h2>' +
        '<p style="margin-top:8px;color:#cbd5e1;">Pastikan sambungan internet aktif untuk memuatkan Three.js daripada CDN, kemudian muat semula halaman.</p></div></div>';
      return;
    }

    const ns = window.SilfosSim;
    const engine = ns.Engine;
    const scene3d = new ns.Scene3D(viewport, engine);
    const arManager = new ns.ARManager(engine, scene3d);
    ns.AR = arManager;
    const ui = new ns.UIController(engine, scene3d, arManager);
    ns.UI = ui;

    engine.addAlert(
      'info',
      'Selamat datang ke Simulator Silfosing 3D! Mulakan dengan Fasa 1: Pakai PPE & Sediakan Paip Kuprum.'
    );
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
