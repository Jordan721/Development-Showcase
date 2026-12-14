(() => {
    'use strict';
    const paused = () => document.documentElement.classList.contains('motion-paused');
    const art = document.querySelector('.hero-art');
    art.querySelectorAll('.floating-tile').forEach((tile, i) => {
        tile.style.setProperty('--depth', [1, .6, .35, .8, 1.2][i]);
    });
    art.addEventListener('pointermove', event => {
        if (paused() || event.pointerType !== 'mouse') return;
        const box = art.getBoundingClientRect();
        art.style.setProperty('--dx', (event.clientX - box.left) / box.width * 26 - 13 + 'px');
        art.style.setProperty('--dy', (event.clientY - box.top) / box.height * 26 - 13 + 'px');
    });
    art.addEventListener('pointerleave', () => {
        art.style.removeProperty('--dx');
        art.style.removeProperty('--dy');
    });

    const totals = [...document.querySelectorAll('.hero-caption strong')].map(node => {
        const value = Number(node.textContent);
        node.parentElement.setAttribute('aria-label', node.parentElement.textContent);
        return {node, value};
    });
    const start = performance.now();
    function count(now) {
        const progress = paused() ? 1 : Math.min(1, Math.max(0, now - start) / 950);
        totals.forEach(({node, value}) => {
            node.textContent = Math.round(value * (1 - (1 - progress) ** 3));
        });
        if (progress < 1) requestAnimationFrame(count);
    }
    requestAnimationFrame(count);

    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
        for (const {target, isIntersecting} of entries) {
            if (!isIntersecting) continue;
            observer.unobserve(target);
            if (!paused()) target.classList.add('arriving');
        }
    });
    document.querySelectorAll('.project-card, .featured-card, .chapter-symbol').forEach(node => {
        node.addEventListener('animationend', () => node.classList.remove('arriving'), {once: true});
        observer.observe(node);
    });
})();
