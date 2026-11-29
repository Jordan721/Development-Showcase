const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  let nextId = 0;
  const context = vm.createContext({
    URL, uid: () => 'link-' + ++nextId,
    localStorage: { getItem: () => null },
    escHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
  });
  for (const file of ['core/state.js', 'features/profile-links.js', 'features/cover-letter.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript', file), 'utf8'), context);
  }
  return context;
}

test('professional URLs normalize bare domains and preserve paths, ports, and query strings', () => {
  const app = setup();
  assert.equal(app.normalizeProfessionalUrl(' example.com/work?q=one#two ').url, 'https://example.com/work?q=one#two');
  assert.equal(app.normalizeProfessionalUrl('https://github.com/alex').url, 'https://github.com/alex');
  assert.equal(app.normalizeProfessionalUrl('example.com:8080/work').url, 'https://example.com:8080/work');
  assert.equal(app.normalizeProfessionalUrl('').valid, true);
});

test('invalid and non-website addresses never produce a navigable URL', () => {
  const app = setup();
  for (const url of ['javascript:alert(1)', 'data:text/html,hello', 'file:///tmp/test', 'mailto:alex@example.com', 'not a url', 'example', 'https://name:secret@example.com']) {
    const result = app.normalizeProfessionalUrl(url);
    assert.equal(result.valid, false, url);
    assert.equal(result.url, '', url);
  }
});

test('custom card markup escapes labels and URLs and disables invalid actions', () => {
  const app = setup();
  const html = app.professionalLinkCard(null, { id: 'a', label: '<Samples>', url: 'javascript:alert(1)' }, 0);
  assert.match(html, /&lt;Samples>/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /data-copy-link disabled/);
  assert.match(html, /data-open-link[^>]* hidden/);
});

test('profile normalization retains labeled custom links through JSON backups and older profiles remain valid', () => {
  const app = setup();
  const profile = vm.runInContext('_normalizeProfile({ links: {github: "https://github.com/alex"}, customLinks: [{id:"samples", label:"Code samples", url:"https://example.com/code"}, null, {}] })', app);
  const reloaded = vm.runInContext('_normalizeProfile(' + JSON.stringify(profile) + ')', app);
  assert.equal(reloaded.customLinks.length, 1);
  assert.equal(reloaded.customLinks[0].id, 'samples');
  assert.equal(reloaded.customLinks[0].label, 'Code samples');
  assert.equal(reloaded.links.github, 'https://github.com/alex');
  assert.equal(vm.runInContext('_normalizeProfile({}).customLinks.length', app), 0);
});

test('cover letter templates resolve saved profile links while leaving missing fields visible', () => {
  const app = setup();
  assert.equal(app.resolveCoverLetterFields('Work: {{portfolio}} / Code: {{github}} / {{linkedin}}', {
    portfolio: 'https://example.com', github: 'https://github.com/alex'
  }), 'Work: https://example.com / Code: https://github.com/alex / {{linkedin}}');
});
