// Browser smoke checks; requires Node 22+ and Chrome/Edge.
// node scripts/check-showcase.cjs "path/to/chrome"
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

async function main() {
    const output = fs.mkdtempSync(path.join(os.tmpdir(), 'showcase-check-'));
    const child = spawn(process.argv[2], ['--headless', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${path.join(output, 'profile')}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let socket;
    try {
        const endpoint = await new Promise((resolve, reject) => {
            let log = '';
            const timeout = setTimeout(() => reject(new Error('Browser connection timed out')), 15000);
            child.on('error', reject);
            child.stderr.on('data', chunk => {
                log += chunk;
                const match = log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
                if (match) { clearTimeout(timeout); resolve(match[1]); }
            });
        });
        socket = new WebSocket(endpoint);
        await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
        let id = 0;
        const pending = new Map();
        socket.onmessage = event => {
            const message = JSON.parse(event.data);
            if (pending.has(message.id)) {
                const { resolve, reject, timeout } = pending.get(message.id);
                clearTimeout(timeout);
                pending.delete(message.id);
                message.error ? reject(new Error(message.error.message)) : resolve(message.result);
            }
        };
        const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
            const requestId = ++id;
            const timeout = setTimeout(() => { pending.delete(requestId); reject(new Error(`${method} timed out`)); }, 20000);
            pending.set(requestId, { resolve, reject, timeout });
            socket.send(JSON.stringify({ id: requestId, method, params, sessionId }));
        });
        const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        const command = (method, params) => send(method, params, sessionId);
        const evaluate = async expression => {
            const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
            if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
            return result.result.value;
        };
        await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await command('Page.navigate', { url: pathToFileURL(path.resolve(__dirname, '../index.html')).href });
        await evaluate(`new Promise(resolve => { const check = () => document.querySelectorAll('.filter-chip[data-tech]').length > 1 ? resolve(true) : setTimeout(check, 100); check(); })`);
        const result = await evaluate(`(() => {
            const cards = [...document.querySelectorAll('.project-card')];
            const search = document.getElementById('projectSearch');
            const visible = () => cards.filter(card => !card.hidden).length;
            const results = { cards: cards.length, screenshots: document.querySelectorAll('.project-card .card-screenshot').length, updates: document.querySelectorAll('.recent-card').length };
            search.value = 'PipelineTrack'; search.dispatchEvent(new Event('input', { bubbles: true }));
            results.search = visible();
            search.value = 'no-such-project-12345'; search.dispatchEvent(new Event('input', { bubbles: true }));
            results.empty = visible() === 0 && !document.getElementById('emptyState').hidden;
            document.getElementById('resetFilters').click();
            results.reset = visible();
            document.querySelector('[data-tech="Canvas"]').click();
            results.technology = visible() > 0 && visible() < cards.length;
            document.getElementById('clearFilters').click();
            document.getElementById('recent').scrollIntoView({ behavior: 'instant' });
            return results;
        })()`);
        assert.deepEqual(result, { cards: 25, screenshots: 25, updates: 3, search: 1, empty: true, reset: 25, technology: true });
        for (const [label, width, height, section] of [['desktop-recent', 1440, 1000, 'recent'], ['desktop-projects', 1440, 1000, 'personal'], ['mobile-projects', 390, 844, 'personal'], ['mobile-recent', 390, 844, 'recent']]) {
            await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
            await evaluate(`document.getElementById('${section}').scrollIntoView({ behavior: 'instant' })`);
            await evaluate(`new Promise(resolve => { const images = [...document.querySelectorAll('.card-screenshot')].filter(img => { const r = img.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }); Promise.all(images.map(img => img.decode().catch(() => {}))).then(resolve); })`);
            const layout = await evaluate(`({ overflow: document.documentElement.scrollWidth > innerWidth, broken: [...document.querySelectorAll('.card-screenshot')].filter(img => img.complete && !img.naturalWidth).map(img => img.src) })`);
            assert.equal(layout.overflow, false, label + ': horizontal overflow');
            assert.deepEqual(layout.broken, [], label + ': broken images');
            const image = await command('Page.captureScreenshot', { format: 'png' });
            fs.writeFileSync(path.join(output, `${label}.png`), Buffer.from(image.data, 'base64'));
        }
        console.log('Passed: 25 previews, 3 updates, search, empty state, reset, tech filter, desktop/mobile layout.');
        console.log(`Screenshots: ${output}`);
        await send('Browser.close');
    } finally {
        if (socket) socket.close();
        child.kill();
    }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
