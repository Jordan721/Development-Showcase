(() => {
    'use strict';
    const cards = [...document.querySelectorAll('.project-card')];
    const dialog = document.getElementById('roulette');
    const reel = dialog.querySelector('.reel');
    const paused = () => document.documentElement.classList.contains('motion-paused');
    let discoveryTimer;

    function reveal(pick) {
        cards.forEach(card => card.classList.remove('discovery-flash'));
        clearTimeout(discoveryTimer);
        pick.scrollIntoView({behavior: paused() ? 'instant' : 'smooth', block: 'center'});
        pick.focus({preventScroll: true});
        pick.classList.add('discovery-flash');
        discoveryTimer = setTimeout(() => pick.classList.remove('discovery-flash'), 1600);
    }

    document.getElementById('surpriseProject').addEventListener('click', () => {
        let available = cards.filter(card => !card.hidden);
        if (!available.length) {
            document.getElementById('clearFilters').click();
            available = cards;
        }
        if (!available.length) return;
        const index = Math.floor(Math.random() * available.length);
        const pick = available[index];
        if (paused() || available.length === 1 || !dialog.showModal) return reveal(pick);

        const strip = document.createElement('div');
        for (let i = 12; i >= 0; i--) {
            const card = available[(index + i) % available.length];
            const row = document.createElement('div');
            row.textContent = card.querySelector('h3').textContent;
            strip.append(row);
        }
        reel.replaceChildren(strip);
        dialog.showModal();
        const spin = strip.animate([
            {transform: 'translateY(0)'},
            {transform: 'translateY(-72rem)'}
        ], {duration: 1500, easing: 'cubic-bezier(.14,.62,.23,1)', fill: 'forwards'});
        dialog.addEventListener('close', () => {
            if (!dialog.open || !strip.isConnected) spin.cancel();
        }, {once: true});
        spin.onfinish = () => {
            if (!dialog.open || !strip.isConnected) return;
            dialog.close();
            reveal(pick);
        };
    });
})();

