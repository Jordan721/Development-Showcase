const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('streak activity escapes job content, shows seven days, and closes without waiting for motion', () => {
  const classes = new Set();
  const close = {};
  const pill = { classList: { add() {}, remove() {} }, setAttribute(name, value) { this[name] = value; }, focus() { this.focused = true; } };
  const panel = {
    hidden: true, innerHTML: '',
    classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
    querySelector: () => close, querySelectorAll: () => []
  };
  const context = vm.createContext({
    document: { getElementById: id => id === 'streak-pill' ? pill : panel },
    STAGE_LABELS: { applied: 'Applied' },
    escHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript/views/dashboard.js'), 'utf8'), context);
  const jobs = [
    { id: 'a', company: '<Studio>', role: 'Designer', stage: 'applied', dateAdded: new Date().toISOString() },
    { id: 'b', company: 'Invalid date', dateAdded: 'invalid' }
  ];
  context.toggleStreakTimeline(jobs);
  assert.equal(panel.hidden, false);
  assert.equal(pill['aria-expanded'], 'true');
  assert.match(panel.innerHTML, /&lt;Studio>/);
  assert.match(panel.innerHTML, /Designer/);
  assert.doesNotMatch(panel.innerHTML, /Invalid date|<Studio>/);
  assert.equal((panel.innerHTML.match(/class="streak-day(?:\s|")/g) || []).length, 7);
  close.onclick();
  assert.equal(panel.hidden, true);
  assert.equal(pill['aria-expanded'], 'false');
  assert.equal(pill.focused, true);
  context.toggleStreakTimeline(jobs);
  panel.onkeydown({ key: 'Escape', stopPropagation() {} });
  assert.equal(panel.hidden, true);
});
