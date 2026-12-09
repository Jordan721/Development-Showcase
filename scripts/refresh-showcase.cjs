// Refresh directory previews and the latest project changes from local Git history.
// Run: node scripts/refresh-showcase.cjs
// Capture missing previews: node scripts/refresh-showcase.cjs --capture --browser="path/to/chrome"
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const http = require('node:http');

const root = path.resolve(__dirname, '..');
const page = path.join(root, 'index.html');
const escape = value => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
let html = fs.readFileSync(page, 'utf8');
const projects = [];
html = html.replace(/<a\b[^>]*class="project-card"[^>]*>[\s\S]*?<\/a>/g, card => {
    const href = card.match(/href="([^"]+)"/)[1];
    const name = card.match(/<h3>(.*?)<\/h3>/)[1];
    const slug = name === 'PipelineTrack' ? 'pipelinetrack' : name === 'AnimateLab' ? 'animatelab' : name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
    const screenshot = `assets/showcase/${slug}.png`;
    let history = null;
    if (!href.startsWith('https:')) {
        const localPath = href.replace(/^\.\//, '');
        const directory = localPath.startsWith('Art/') && !localPath.endsWith('/index.html') ? localPath : localPath.endsWith('.html') ? path.posix.dirname(localPath) : localPath;
        const result = execFileSync('git', ['log', '-1', '--format=%cs|%H', '--', directory], { cwd: root, encoding: 'utf8' }).trim();
        if (result) {
            const [date, commit] = result.split('|');
            history = { date, commit };
        }
    }
    const description = card.match(/<p>([\s\S]*?)<\/p>/)[1].replace(/\s+/g, ' ').trim();
    projects.push({ href, name, screenshot, description, history });
    card = card.replace(/\s*<img class="card-screenshot"[^>]*>/, '');
    return card.replace(/(<h3>)/, `<img class="card-screenshot" src="./${screenshot}" alt="${escape(name)} preview" width="1200" height="800" loading="lazy" decoding="async">\n                    $1`);
});

// A collection-wide commit can touch several cards; show that update just once.
const seenCommits = new Set();
const recent = projects.filter(project => project.history).sort((a, b) => b.history.date.localeCompare(a.history.date) || a.name.localeCompare(b.name)).filter(project => {
    if (seenCommits.has(project.history.commit)) return false;
    seenCommits.add(project.history.commit);
    return true;
}).slice(0, 3);
const section = `<!-- recent-projects:start -->
        <section class="recent-projects" id="recent" aria-labelledby="recent-title">
            <div class="recent-heading">
                <div><span class="eyebrow">STILL BUILDING</span><h2 id="recent-title">Recently updated.</h2></div>
                <p>The latest project changes, from my build history.</p>
            </div>
            <div class="recent-grid">
${recent.map(project => {
    const label = new Date(`${project.history.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    return `                <article class="recent-card">
                    <time datetime="${project.history.date}">${label}</time>
                    <h3><a href="${escape(project.href)}">${escape(project.name)} <span aria-hidden="true">↗</span></a></h3>
                    <p>${escape(project.description)}</p>
                    <a class="recent-history" href="https://github.com/Jordan721/Development-Showcase/commit/${project.history.commit}" target="_blank" rel="noopener noreferrer">View changes<span class="sr-only"> to ${escape(project.name)}</span> ↗</a>
                </article>`;
}).join('\n')}
            </div>
        </section>
        <!-- recent-projects:end -->`;
if (html.includes('<!-- recent-projects:start -->')) {
    html = html.replace(/<!-- recent-projects:start -->[\s\S]*?<!-- recent-projects:end -->/, section);
} else {
    html = html.replace('        <section class="directory"', `        ${section}\n        <section class="directory"`);
}
fs.writeFileSync(page, html);
console.log(`Refreshed ${projects.length} previews and ${recent.length} recent projects.`);

async function capture() {
    const browser = process.argv.find(arg => arg.startsWith('--browser='))?.slice(10);
    if (!browser || !fs.existsSync(browser)) throw new Error('Pass --browser with the path to a Chrome or Edge executable.');
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
    const server = http.createServer((req, res) => {
        const filename = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
        if (!filename.startsWith(root + path.sep) && filename !== root) { res.writeHead(403).end(); return; }
        const file = fs.existsSync(filename) && fs.statSync(filename).isDirectory() ? path.join(filename, 'index.html') : filename;
        if (!fs.existsSync(file)) { res.writeHead(404).end(); return; }
        res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
        fs.createReadStream(file).pipe(res);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        for (const project of projects) {
            const output = path.join(root, project.screenshot);
            if (fs.existsSync(output)) continue;
            const url = project.href.startsWith('https:') ? project.href : new URL(project.href, `http://127.0.0.1:${server.address().port}/`).href;
            await new Promise((resolve, reject) => {
                const child = spawn(browser, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--window-size=1200,800', '--virtual-time-budget=3500', '--timeout=15000', `--screenshot=${output}`, url], { windowsHide: true, stdio: 'ignore' });
                child.on('error', reject);
                child.on('exit', code => code === 0 && fs.existsSync(output) ? resolve() : reject(new Error(`Capture failed: ${project.name} (${code})`)));
            });
            console.log(`Captured ${project.name}`);
        }
    } finally { server.close(); }
}
if (process.argv.includes('--capture')) capture().catch(error => { console.error(error.message); process.exitCode = 1; });
