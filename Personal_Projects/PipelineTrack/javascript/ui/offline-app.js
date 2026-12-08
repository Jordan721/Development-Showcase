/* Installability and a verified offline shell; user records remain in localStorage. */
'use strict';
document.addEventListener('DOMContentLoaded', () => {
  const panel = document.createElement('section'); panel.className = 'toolkit-panel';
  panel.innerHTML = '<h2>Use PipelineTrack offline</h2><p id="offline-app-status" role="status">Preparing offline access…</p><button type="button" class="btn-secondary" id="install-pipelinetrack" hidden>Install PipelineTrack</button><p>Add this app from your browser’s install menu, or use Share → Add to Home Screen on supported phones. Records stay in this browser; installation does not sync devices. External courses, maps, and website scans need a connection.</p>';
  document.getElementById('view-profile').append(panel);
  const status = panel.querySelector('#offline-app-status');
  const button = panel.querySelector('button'); let installPrompt;
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; button.hidden = false; });
  button.onclick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; button.hidden = true;
  };
  window.addEventListener('appinstalled', () => { button.hidden = true; });
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    status.textContent = 'Offline installation needs HTTPS or localhost. Open the hosted app to enable it.'; return;
  }
  const updateStatus = () => { status.textContent = navigator.serviceWorker.controller ? (navigator.onLine ? 'Offline access is ready. Core tracking works without a connection.' : 'You are offline. Core tracking is available; external services need a connection.') : 'Offline files are being prepared. Reload after setup finishes to enable offline access.'; };
  navigator.serviceWorker.addEventListener('controllerchange', updateStatus);
  window.addEventListener('online', updateStatus); window.addEventListener('offline', updateStatus);
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then(async registration => {
    await navigator.serviceWorker.ready; updateStatus();
    if (registration.waiting) status.textContent = 'An app update is ready. Close all PipelineTrack tabs and reopen to use it.';
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) status.textContent = 'An app update is ready. Close all PipelineTrack tabs and reopen to use it.'; });
    });
  }).catch(() => { status.textContent = 'Offline setup did not finish. Connect to the internet and reload to retry. Your saved records are still available in this browser.'; });
});
