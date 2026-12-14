(() => {
    'use strict';
    const motionToggle = document.getElementById('motionToggle');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let motionPaused = reducedMotion.matches;

    function updateMotion() {
        document.documentElement.classList.toggle('motion-paused', motionPaused);
        motionToggle.textContent = motionPaused ? 'Resume motion' : 'Pause motion';
        motionToggle.setAttribute('aria-pressed', String(motionPaused));
    }
    motionToggle.addEventListener('click', () => {
        motionPaused = !motionPaused;
        updateMotion();
    });
    reducedMotion.addEventListener('change', event => {
        motionPaused = event.matches;
        updateMotion();
    });
    updateMotion();
    // Decorative motion only needs to run while it can be seen.
    if ('IntersectionObserver' in window) {
        const motionObserver = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                entry.target.classList.toggle('motion-offscreen', !entry.isIntersecting);
            });
        });
        document.querySelectorAll('.hero-art, .ticker').forEach(element => {
            motionObserver.observe(element);
        });
    }
    function updatePageVisibility() {
        document.documentElement.classList.toggle('motion-inactive', document.hidden);
    }
    document.addEventListener('visibilitychange', updatePageVisibility);
    updatePageVisibility();
})();
