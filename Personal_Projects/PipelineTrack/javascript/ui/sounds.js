/* Optional, locally generated feedback. Visual messages remain the source of truth. */
(() => {
  'use strict';
  const control = document.getElementById('workspace-sounds');
  let enabled = false;
  let context;
  let lastPlayed = -Infinity;
  let generation = 0;
  try { enabled = localStorage.getItem('pt-sounds') === 'on'; } catch { /* Session only. */ }
  control.value = enabled ? 'on' : 'off';

  function unlock() {
    if (!enabled) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      context ||= new Audio();
      if (context.state === 'suspended') context.resume().catch(() => {});
    } catch { /* Audio is optional. */ }
  }
  document.addEventListener('pointerdown', unlock, { passive: true });
  document.addEventListener('keydown', unlock);

  window.playFeedbackSound = async (kind) => {
    if (!enabled || document.hidden) return;
    const patterns = { success: [523, 659], error: [220, 165], milestone: [523, 659, 784], theme: [392, 587] };
    if (!patterns[kind] || performance.now() - lastPlayed < 700) return;
    const currentGeneration = generation;
    try {
      unlock();
      if (!context) return;
      if (context.state === 'suspended') await context.resume();
      if (!enabled || generation !== currentGeneration || document.hidden || context.state !== 'running') return;
      if (performance.now() - lastPlayed < 700) return;
      lastPlayed = performance.now();
      patterns[kind].forEach((frequency, index) => {
        const start = context.currentTime + index * 0.09;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.035, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        oscillator.start(start);
        oscillator.stop(start + 0.15);
      });
    } catch { /* Unsupported or blocked audio must never interrupt an action. */ }
  };
  control.addEventListener('change', () => {
    enabled = control.value === 'on';
    generation++;
    try { localStorage.setItem('pt-sounds', enabled ? 'on' : 'off'); } catch { /* Session only. */ }
    if (enabled) window.playFeedbackSound('success');
    else if (context?.state === 'running') context.suspend().catch(() => {});
    document.getElementById('workspace-settings-status').textContent = enabled ? 'Sound feedback on.' : 'Sound feedback off.';
  });
})();
