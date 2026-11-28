const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('shared counter reaches its target, respects reduced motion, and stops after removal', () => {
  let reduced = false;
  const frames = [];
  const context = vm.createContext({
    document: { documentElement: { getAttribute: () => reduced ? 'reduce' : 'system' } },
    window: { matchMedia: () => ({ matches: false }) },
    performance: { now: () => 0 },
    requestAnimationFrame: callback => frames.push(callback)
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript/ui/animations.js'), 'utf8'), context);
  const value = { isConnected: true, textContent: '' };
  context.animateCountUp(value, 75, '%', 650);
  frames.shift()(325);
  assert.ok(parseInt(value.textContent, 10) > 0 && parseInt(value.textContent, 10) < 75);
  frames.shift()(650);
  assert.equal(value.textContent, '75%');
  assert.equal(frames.length, 0);

  context.animateCountUp(value, 90, '%', 650);
  value.isConnected = false;
  frames.shift()(325);
  assert.equal(value.textContent, '75%');
  assert.equal(frames.length, 0);

  reduced = true;
  value.isConnected = true;
  context.animateCountUp(value, 90, '%', 650);
  assert.equal(value.textContent, '90%');
  assert.equal(frames.length, 0);
});
