const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

function workspace() {
  const storage = new Map();
  const elements = new Map();
  const element = () => ({ children: [], value: '', dataset: {}, checked: false, append(...nodes) { this.children.push(...nodes); }, replaceChildren() { this.children = []; }, setAttribute() {}, focus() {} });
  const context = vm.createContext({ console, URL, Date, Blob, setTimeout,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) },
    document: { addEventListener() {}, createElement: element, getElementById: id => elements.get(id) || null },
    toast() {}, uid: () => 'new-id', escHtml: text => String(text), recordGoalProgress() {},
    openJobDetail() {}, renderProfile() {}, renderAnalytics() {}, renderBoard() {},
  });
  context.window = context;
  vm.runInContext(fs.readFileSync(path.join(root, 'javascript/core/state.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(root, 'javascript/features/search-toolkit.js'), 'utf8'), context);
  return { context, storage, elements, element, run: code => vm.runInContext(code, context) };
}

test('source rates exclude saved records, retain historical interviews, and separate unspecified sources', () => {
  const app = workspace();
  const rows = JSON.parse(app.run(`JSON.stringify(sourceOutcomes([
    { source: 'Referral', stage: 'saved' },
    { source: 'Referral', stage: 'declined', dateApplied: '2026-01-01', stageHistory: [{stage:'interview', observed:false}] },
    { source: 'Referral', stage: 'offer' },
    { source: 'Job fair', stage: 'archived', stageHistory: [{stage:'interview', observed:true}] },
    { stage: 'applied' },
    { source: '__proto__', stage: 'saved' }
  ]))`));
  assert.deepEqual(rows.find(r => r.name === 'Referral'), {name:'Referral',saved:3,applied:2,interviews:2,offers:1});
  assert.equal(rows.find(r => r.name === 'Job fair').interviews, 0);
  assert.equal(rows.find(r => r.name === 'Unspecified').applied, 1);
  assert.equal(rows.find(r => r.name === '__proto__').saved, 1);
});

test('saved search restores actual board controls and globals, and deletion persists', () => {
  const app = workspace();
  for (const id of ['saved-search-list', 'show-archived', 'board-search', 'board-filter-stage', 'board-filter-work-type', 'board-filter-seniority', 'board-sort-table']) app.elements.set(id, app.element());
  app.run(`state.profile.savedSearches = [{id:'s1',name:'Remote applications',query:'engineer',stage:'saved',workType:'Remote',seniority:'Entry Level',period:'month',sort:'fit-desc',showArchived:true}]; renderSavedSearches()`);
  app.elements.get('saved-search-list').children[0].children[0].onclick();
  assert.equal(app.run('boardSearch'), 'engineer');
  assert.equal(app.run('boardPeriod'), 'month');
  assert.equal(app.elements.get('board-filter-work-type').value, 'Remote');
  assert.equal(app.elements.get('show-archived').checked, true);
  app.elements.get('saved-search-list').children[0].children[1].onclick();
  assert.equal(JSON.parse(app.storage.get('pt_profile')).savedSearches.length, 0);
});

test('JSON normalization retains story text, searches, and per-job tasks; no-op saves do not increase backup changes', () => {
  const app = workspace();
  app.run(`state.profile.starStories = [{id:'story',title:'Resolved outage',tags:'debugging',situation:'Production issue',task:'Restore service',action:'Traced a query',result:'Recovered'}];
    state.profile.savedSearches = [{id:'search',name:'Remote',workType:'Remote'}];
    state.jobs = [{id:'job',role:'Engineer',company:'Example',stage:'saved',applicationTasks:[{id:'t',text:'Ask for referral',done:true}]}]; save();`);
  const changes = app.storage.get('pt_backup_changes');
  app.run('save()');
  assert.equal(app.storage.get('pt_backup_changes'), changes);
  const normalized = JSON.parse(app.run('JSON.stringify(_normalizeBackupData({jobs:state.jobs,profile:state.profile}))'));
  assert.equal(normalized.profile.starStories[0].result, 'Recovered');
  assert.equal(normalized.profile.savedSearches[0].workType, 'Remote');
  assert.equal(normalized.jobs[0].applicationTasks[0].done, true);
  app.run(`state.profile.starStories[0].result = 'Recovered faster'; save()`);
  assert.equal(Number(app.storage.get('pt_backup_changes')), Number(changes) + 1);
});

test('failed saves restore toolkit changes for a safe retry', () => {
  const app = workspace();
  assert.equal(app.run(`state.profile.starStories = []; toolkitSave(() => {state.profile.starStories.push({id:'new'});}, () => {state.profile.starStories = [];})`), true);
  app.context.save = () => { throw new Error('Storage blocked'); };
  assert.equal(app.run(`toolkitSave(() => {state.profile.starStories.push({id:'bad'});}, () => {state.profile.starStories.pop();})`), false);
  assert.equal(app.run('state.profile.starStories.length'), 1);
});

test('a recent backup becomes due after ten changed saves, and zero changes hide its reminder', () => {
  const app = workspace();
  app.context.document.querySelector = () => app.element();
  app.elements.set('backup-health', app.element());
  app.elements.set('workspace-backup-reminder', app.element());
  vm.runInContext(fs.readFileSync(path.join(root, 'javascript/features/job-workspace.js'), 'utf8'), app.context);
  app.run(`state.jobs = [{id:'job',stage:'saved'}]`);
  app.storage.set('pt_last_backup', new Date().toISOString());
  app.storage.set('pt_backup_changes','10');
  app.run('renderBackupHealth()');
  assert.equal(app.elements.get('workspace-backup-reminder').hidden,false);
  assert.match(app.elements.get('backup-health').textContent,/10 saved changes/);
  app.storage.set('pt_backup_changes','0');
  app.run('renderBackupHealth()');
  assert.equal(app.elements.get('workspace-backup-reminder').hidden,true);
});

test('offline worker serves cached navigation including demo, ignores private/external requests, and prunes only own caches', async () => {
  const listeners = {}; const deleted = []; const matches = [];
  const scope = 'https://example.test/Development-Showcase/Personal_Projects/PipelineTrack/';
  const self = { PT_OFFLINE_VERSION: 'test', PT_OFFLINE_ASSETS: ['./index.html','./javascript/core/state.js'], registration:{scope}, clients:{claim:async()=>{}}, addEventListener:(name,fn)=>{listeners[name]=fn;} };
  const context = vm.createContext({ self, URL, Request, importScripts() {}, fetch: async () => {throw new Error('offline');}, caches: {open:async()=>({match:async request => { matches.push(request); return 'cached-shell'; }}),keys:async()=>['pipelinetrack-shell-old','pipelinetrack-shell-test','another-app'],delete:async key=>deleted.push(key)} });
  vm.runInContext(fs.readFileSync(path.join(root,'sw.js'),'utf8'), context);
  let response;
  listeners.fetch({request:{method:'GET',mode:'navigate',url:scope+'index.html?demo=1'},respondWith:p=>{response=p;}});
  assert.equal(await response, 'cached-shell'); assert.equal(matches[0], scope+'index.html');
  for (const url of ['https://external.test/profile',scope+'api/private',scope+'unknown-page.html']) {
    let intercepted = false;
    listeners.fetch({request:{method:'GET',mode:'cors',url},respondWith:()=>{intercepted=true;}});
    assert.equal(intercepted,false);
  }
  let activated; listeners.activate({waitUntil:p=>{activated=p;}}); await activated;
  assert.deepEqual(deleted,['pipelinetrack-shell-old']);
});

test('offline shell includes every local page dependency and valid install icons', () => {
  const context = {self:{}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'offline-assets.js'),'utf8'),context);
  const assets = context.self.PT_OFFLINE_ASSETS;
  const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
  for (const [,file] of html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="([^"?#]+)"/g)) {
    if (/^https?:/.test(file)) continue;
    assert.ok(assets.includes('./'+file),file);
  }
  for (const file of assets) assert.ok(fs.existsSync(path.resolve(root,file)),file);
  const manifest = JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
  assert.equal(manifest.scope,'./');
  for (const icon of manifest.icons) {
    const png = fs.readFileSync(path.join(root,icon.src));
    assert.equal(png.readUInt32BE(16),Number(icon.sizes.split('x')[0]));
  }
});
