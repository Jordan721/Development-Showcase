const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const listeners = {};
  const timers = new Map();
  let nextTimer = 0;
  let observe;
  const events = prefix => ({ addEventListener: (type, fn) => { listeners[prefix + type] = fn; } });
  const context = vm.createContext({
    document: { ...events(''), documentElement: events('root:'), body: {} },
    window: events('window:'),
    setTimeout: fn => { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout: id => timers.delete(id),
    MutationObserver: class { constructor(fn) { observe = fn; } observe() {} }
  });
  const source = fs.readFileSync(path.join(__dirname, '../javascript/ui/ux-enhancements.js'), 'utf8');
  vm.runInContext(source.slice(source.indexOf('function initHoverPopup('), source.indexOf('function initFitTooltip(')), context);
  let visible = false;
  const card = { isConnected: true, matches: () => true, closest: () => card };
  context.initHoverPopup({ classList: { remove: () => { visible = false; } } }, '.card', 480, () => { visible = true; });
  return {
    card, timers, listeners,
    enter: () => listeners.mouseover({ target: card }),
    flush: () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); },
    removed: () => { card.isConnected = false; observe(); },
    visible: () => visible
  };
}

test('leaving a card cancels its pending preview; moving between children keeps it', () => {
  const h = setup();
  h.enter();
  h.listeners.mouseout({ target: h.card, relatedTarget: h.card });
  assert.equal(h.timers.size, 1);
  h.listeners.mouseout({ target: h.card, relatedTarget: null });
  h.flush();
  assert.equal(h.visible(), false);
});

test('interaction and viewport changes cancel pending previews and dismiss visible ones', () => {
  for (const event of ['pointerdown', 'click', 'dragstart', 'keydown', 'scroll', 'root:mouseleave', 'visibilitychange', 'window:blur', 'window:resize']) {
    const h = setup();
    h.enter();
    h.listeners[event]();
    h.flush();
    assert.equal(h.visible(), false, event);
    h.enter();
    h.flush();
    assert.equal(h.visible(), true);
    h.listeners[event]();
    assert.equal(h.visible(), false, event);
  }
});

test('removing a hovered card dismisses its preview and cancels pending display', () => {
  for (const shown of [false, true]) {
    const h = setup();
    h.enter();
    if (shown) h.flush();
    h.removed();
    h.flush();
    assert.equal(h.visible(), false);
  }
});
