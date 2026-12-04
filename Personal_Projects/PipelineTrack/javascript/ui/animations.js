/*
 * Reusable count-up, card entrance, bar, and skill-tag animation helpers.
 * Called by view renderers; motion preferences determine whether effects should run.
 */

'use strict';

/* ══════════════════════════════════════════════════════════
   animations.js — PipelineTrack animation helpers
   All functions are globals so app.js can call them without
   imports. Guards (typeof checks) in app.js make each call
   safe even if this file is ever removed.
   ══════════════════════════════════════════════════════════ */

/* ─── COUNT-UP ──────────────────────────────────────────────
   Ticks el.textContent from 0 → target over `duration` ms.
   suffix: string appended after the number (e.g. '%').
   Uses ease-out cubic so it starts fast and settles gently.
   ──────────────────────────────────────────────────────────── */
/* Respect reduced motion immediately and stop updating counters whose elements have left the document. */
function animateCountUp(el, target, suffix, duration) {
  suffix = suffix || '';
  duration = duration || 700;
  if (!el || target === null || isNaN(target)) return;
  if (document.documentElement.getAttribute('data-motion') === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = Math.round(target) + suffix;
    return;
  }

  const start = performance.now();

  function tick(now) {
    if (!el.isConnected) return;
    if (document.documentElement.getAttribute('data-motion') === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = Math.round(target) + suffix;
      return;
    }
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
    el.textContent = Math.round(eased * target) + suffix;
    if (t < 1) requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}

/* ─── DASHBOARD STATS ───────────────────────────────────────
   Called at the end of renderDashboard().
   Reads [data-count] and [data-suffix] set by the render
   function, then plays the reveal animation + count-up.
   ──────────────────────────────────────────────────────────── */
function animateDashboardStats() {
  if (compactWorkspace.matches) return;
  document.querySelectorAll('.stat-value[data-count]').forEach(function (el, i) {
    var target = parseFloat(el.dataset.count);
    var suffix = el.dataset.suffix || '';

    // Stagger each card slightly so they cascade in
    var delay = i * 60;
    setTimeout(function () {
      el.classList.remove('stat-reveal');
      void el.offsetWidth; // force reflow to restart animation
      el.classList.add('stat-reveal');
      animateCountUp(el, target, suffix, 650);
    }, delay);
  });
}

/* ─── BOARD CARD STAGGER ────────────────────────────────────
   Called at the end of renderBoard().
   Adds .card-enter to every .job-card with a staggered delay
   so they cascade down the columns rather than all appearing
   at once.
   ──────────────────────────────────────────────────────────── */
function animateBoardCards() {
  document.querySelectorAll('.job-card').forEach(function (card, i) {
    card.classList.remove('card-enter');
    void card.offsetWidth;
    card.classList.add('card-enter');
    card.style.animationDelay = (i * 38) + 'ms';
  });
}

/* ─── BAR FILL ──────────────────────────────────────────────
   Resets matching bars to width 0, then in the next frame
   restores the target width so the CSS transition plays from
   zero. Works for both pipeline bars and coverage bars.
   ──────────────────────────────────────────────────────────── */
function animateBars(selector) {
  if (compactWorkspace.matches) return;
  requestAnimationFrame(function () {
    document.querySelectorAll(selector).forEach(function (bar) {
      var target = bar.style.width;
      bar.style.transition = 'none';
      bar.style.width = '0';
      requestAnimationFrame(function () {
        bar.style.transition = '';
        bar.style.width = target;
      });
    });
  });
}

/* ─── SKILL TAG POP-IN ──────────────────────────────────────
   Animates the newly-added skill tag.
   skillName: the exact name used (matches data-skill attribute).
   Because grouping re-sorts the list, we look up the tag by
   name rather than assuming it's last in the DOM.
   ──────────────────────────────────────────────────────────── */
function animateNewSkillTags(count, skillName) {
  var container = document.getElementById('skill-tags-container');
  if (!container) return;

  var target = skillName ?
    container.querySelector('[data-skill="' + skillName + '"]') :
    null;

  if (target) {
    target.classList.remove('skill-pop');
    void target.offsetWidth;
    target.classList.add('skill-pop');
  }
}
