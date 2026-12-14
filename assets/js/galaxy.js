(() => {
    'use strict';
    const canvas = document.getElementById('galaxy');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const panel = document.getElementById('experience');
    const root = document.documentElement;
    const tau = Math.PI * 2;

    // Paint the dust lanes once. Only their projection changes each frame.
    function createGalaxy() {
        const dust = document.createElement('canvas');
        dust.width = dust.height = 1200;
        const paint = dust.getContext('2d');
        paint.translate(600, 600);
        paint.globalCompositeOperation = 'lighter';
        const colors = ['#9580ff', '#ff97ce', '#72dcff', '#fff0dd'];
        for (let i = 0; i < 24000; i++) {
            const r = 560 * Math.random();
            const angle = i % 3 * tau / 3 + r / 110 + (Math.random() + Math.random() - 1) * .85;
            const size = Math.random() ** 4 * 3 + .6;
            paint.fillStyle = colors[i % colors.length];
            paint.globalAlpha = (1 - r / 600) * .85;
            paint.fillRect(r * Math.cos(angle), r * Math.sin(angle), size, size);
        }
        return dust;
    }

    let dust;
    const stars = Array.from({length: 360}, () => ({
        x: Math.random(), y: Math.random(), phase: Math.random() * tau
    }));
    let width, height, target, ship, frame, previous, time = 0;
    let visible = false;

    function draw(now) {
        const paused = root.classList.contains('motion-paused');
        const dt = paused || !previous ? 0 : Math.min((now - previous) / 1000, .05);
        previous = now;
        time += dt;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = 'white';
        for (const star of stars) {
            ctx.globalAlpha = .55 + .4 * Math.sin(time * 1.6 + star.phase);
            ctx.fillRect(star.x * width, star.y * height, 1.4, 1.4);
        }
        ctx.globalAlpha = 1;
        ctx.save();
        ctx.translate(width / 2, height / 2);
        ctx.rotate(-.22);
        ctx.scale(width / 1200, height / 1950);
        ctx.rotate(time * .065);
        ctx.drawImage(dust, -600, -600);
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 430);
        glow.addColorStop(0, '#fffceb');
        glow.addColorStop(.09, '#ffc793ef');
        glow.addColorStop(.32, '#ef69c058');
        glow.addColorStop(1, '#7639fc00');
        ctx.fillStyle = glow;
        ctx.fillRect(-430, -430, 860, 860);
        ctx.restore();

        // Approach a docking point beside the selected planet.
        const dx = target.x - ship.x;
        const dy = target.y - ship.y;
        const distance = Math.hypot(dx, dy);
        const step = paused ? 1 : 1 - Math.exp(-dt * 4);
        ship.x += dx * step;
        ship.y += dy * step;
        ctx.save();
        ctx.translate(ship.x, ship.y);
        ctx.rotate(distance > 1 && !paused ? Math.atan2(dy, dx) : -.8);
        ctx.shadowColor = '#60faff';
        ctx.shadowBlur = 9;
        ctx.fillStyle = '#69ffff';
        ctx.beginPath();
        ctx.moveTo(-4, -2);
        ctx.lineTo(-12 - Math.min(38, paused ? 0 : distance / 5), 0);
        ctx.lineTo(-4, 2);
        ctx.fill();
        ctx.fillStyle = 'white';
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-8, 7);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-8, -7);
        ctx.fill();
        ctx.restore();
        if (!paused) frame = requestAnimationFrame(draw);
    }

    function refresh() {
        cancelAnimationFrame(frame);
        previous = 0;
        if (!visible || document.hidden || !panel.classList.contains('view-universe')) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width) return;
        if (!dust) dust = createGalaxy();
        if (width !== rect.width || height !== rect.height) {
            width = rect.width;
            height = rect.height;
            const ratio = Math.min(devicePixelRatio, 2);
            canvas.width = width * ratio;
            canvas.height = height * ratio;
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ship = {x: width / 2, y: height / 2};
        }
        const planet = panel.querySelector('[aria-pressed=true] span').getBoundingClientRect();
        target = {
            x: planet.left - rect.left + (planet.left - rect.left < width / 2 ? planet.width + 22 : -22),
            y: planet.top - rect.top + planet.height / 2
        };
        draw(performance.now());
    }

    const changes = new MutationObserver(refresh);
    changes.observe(panel, {attributes: true, attributeFilter: ['class']});
    changes.observe(root, {attributes: true, attributeFilter: ['class']});
    changes.observe(panel.querySelector('.worlds'), {subtree: true, attributes: true, attributeFilter: ['aria-pressed']});
    new ResizeObserver(refresh).observe(canvas);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        refresh();
    }).observe(canvas);
    document.addEventListener('visibilitychange', refresh);
})();

