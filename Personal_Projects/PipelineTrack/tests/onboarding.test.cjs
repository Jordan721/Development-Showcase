const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('the six-step guide keeps labels, navigation, progress, and completion in sync', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const numbers = [...html.matchAll(/class="onboarding-step(?: active)?" data-step="(\d+)"/g)].map(match => Number(match[1]));
  const dots = [...html.matchAll(/class="onboarding-dot(?: active)?" data-dot="(\d+)"/g)].map(match => Number(match[1]));
  assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(dots, numbers);
  const node = () => ({ style: {}, attributes: {}, handlers: {}, classList: {
    active: false, add() {}, remove() {}, contains() { return this.active; }, toggle(name, value) { this.active = value; }
  }, setAttribute(key, value) { this.attributes[key] = value; }, addEventListener(type, callback) { this.handlers[type] = callback; } });
  const steps = numbers.map(number => ({ ...node(), dataset: { step: String(number) }, label: {}, querySelector() { return this.label; } }));
  const dotNodes = numbers.map(number => ({ ...node(), dataset: { dot: String(number) } }));
  const elements = new Map();
  const get = id => { if (!elements.has(id)) elements.set(id, node()); return elements.get(id); };
  const storage = new Map();
  const context = vm.createContext({
    document: {
      getElementById: get, querySelector: () => ({ scrollTop: 0 }), addEventListener() {},
      querySelectorAll: selector => selector === '.onboarding-step' ? steps : selector === '.onboarding-dot' ? dotNodes : []
    },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    setTimeout: callback => callback()
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'javascript/ui/onboarding.js'), 'utf8'), context);
  assert.equal(get('modal-onboarding').attributes['aria-hidden'], 'false');
  for (let index = 0; index < 5; index++) get('onboarding-next').handlers.click();
  assert.equal(steps[5].classList.active, true);
  assert.equal(steps[5].label.textContent, 'Step 6 of 6');
  assert.equal(get('onboarding-next').textContent, 'Get Started');
  assert.equal(get('onboarding-progress-fill').style.width, '100%');
  assert.equal(get('ob-arrow-next').disabled, true);
  get('onboarding-prev').handlers.click();
  assert.equal(steps[4].classList.active, true);
  get('onboarding-next').handlers.click(); get('onboarding-next').handlers.click();
  assert.equal(storage.get('pt-onboarded'), '1');
  assert.equal(get('modal-onboarding').attributes['aria-hidden'], 'true');
  get('onboarding-help-btn').handlers.click();
  assert.equal(steps[0].classList.active, true);
});
