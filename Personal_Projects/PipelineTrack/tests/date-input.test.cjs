const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup(order = 'default') {
  const context = vm.createContext({ document: { documentElement: { getAttribute: () => order } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript/core/utils.js'), 'utf8'), context);
  return context;
}
const reference = new Date(2026, 10, 29, 12);

test('unambiguous dates work in either numeric order regardless of display preference', () => {
  for (const order of ['default', 'mdy', 'dmy']) {
    const app = setup(order);
    for (const input of ['11/29/2026', '29/11/2026', '11-29-2026', '29.11.2026', '2026-11-29', '2026/11/29']) {
      assert.equal(app.parseJobDate(input, reference).date, '2026-11-29', order + ': ' + input);
    }
  }
});

test('ambiguous numeric dates follow the selected format and report the interpretation', () => {
  const mdy = setup('mdy').parseJobDate('03/04/2026', reference);
  const dmy = setup('dmy').parseJobDate('03/04/2026', reference);
  assert.equal(mdy.date, '2026-03-04');
  assert.equal(mdy.inputOrder, 'mdy');
  assert.equal(dmy.date, '2026-04-03');
  assert.equal(dmy.inputOrder, 'dmy');
  assert.equal(setup().parseJobDate('03/04/2026', reference).date, '2026-03-04');
});

test('month names work in either order, including common abbreviations and ordinals', () => {
  const app = setup();
  for (const input of ['November 29, 2026', 'Nov. 29 2026', '29 November 2026', '29th Nov, 2026']) {
    assert.equal(app.parseJobDate(input, reference).date, '2026-11-29', input);
  }
  assert.equal(app.parseJobDate('Sept 1, 2026', reference).date, '2026-09-01');
});

test('impossible dates and incomplete or mixed numeric formats are rejected', () => {
  const app = setup();
  for (const input of ['02/29/2025', '31/04/2026', '13/14/2026', '00/12/2026', '11/29/26', '11/29', '11/29-2026', 'February 30, 2026']) {
    assert.equal(app.parseJobDate(input, reference), null, input);
  }
  assert.equal(app.parseJobDate('29/02/2024', reference).date, '2024-02-29');
});

test('relative dates and approximate posting dates keep working', () => {
  const app = setup();
  assert.equal(app.parseJobDate('today', reference).date, '2026-11-29');
  assert.equal(app.parseJobDate('28 days ago', reference).date, '2026-11-01');
  assert.equal(app.parseJobDate('in 7 days', reference).date, '2026-12-06');
  assert.equal(app.parseJobDate('30+ days ago', reference).approximate, true);
  const approximate = app.parseJobDate('On or before 29 November 2026', reference);
  assert.equal(approximate.date, '2026-11-29');
  assert.equal(approximate.approximate, true);
  assert.equal(app.parseJobDate('', reference).date, '');
});
