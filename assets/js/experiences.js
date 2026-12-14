(() => {
    'use strict';
    const controls = document.querySelector('.experience-switch');
    const panel = document.getElementById('experience');
    const worlds = panel.querySelector('.worlds');
    const destinations = panel.querySelector('.destinations');
    const chapters = [...document.querySelectorAll('.chapter')];
    let selected = chapters[0];

    // Read the full collection, even when Explore has active filters.
    function showChapter(chapter) {
        selected = chapter;
        for (const button of worlds.children) {
            button.setAttribute('aria-pressed', String(button.dataset.chapter === chapter.id));
        }
        const cards = [...chapter.querySelectorAll('.project-card')];
        document.getElementById('worldTitle').textContent =
            chapter.querySelector('.eyebrow').textContent.split('—').pop().trim() + ' / ' + cards.length;
        destinations.replaceChildren(...cards.map((card, index) => {
            const link = document.createElement('a');
            link.style.setProperty('--delay', index * 38 + 'ms');
            link.href = card.href;
            if (card.target) link.target = card.target;
            link.rel = card.rel;
            const preview = card.querySelector('.card-screenshot')?.cloneNode();
            if (preview) {
                preview.alt = '';
                preview.removeAttribute('class');
                link.append(preview);
            }
            link.append(card.querySelector('h3').textContent.trim());
            return link;
        }));
    }

    for (const chapter of chapters) {
        const button = document.createElement('button');
        button.dataset.chapter = chapter.id;
        const icon = document.createElement('span');
        icon.setAttribute('aria-hidden', 'true');
        button.append(icon, chapter.id[0].toUpperCase() + chapter.id.slice(1));
        button.addEventListener('click', () => showChapter(chapter));
        worlds.append(button);
    }

    function switchView(view) {
        const explore = view === 'explore';
        document.getElementById('exploreView').hidden = !explore;
        panel.hidden = explore;
        panel.className = 'view-' + view;
        for (const button of controls.querySelectorAll('button')) {
            button.setAttribute('aria-pressed', String(button.dataset.view === view));
        }
        if (!explore) {
            document.getElementById('viewTitle').textContent =
                view === 'desktop' ? 'JordanOS' : 'Project universe';
            showChapter(selected);
        }
    }

    for (const button of controls.querySelectorAll('button')) {
        button.addEventListener('click', () => switchView(button.dataset.view));
    }
    // Restore anchor targets before the browser scrolls to them.
    for (const link of document.querySelectorAll('a[href="#home"], a[href="#explore"]')) {
        link.addEventListener('click', () => switchView('explore'));
    }
    controls.hidden = false;
})();
