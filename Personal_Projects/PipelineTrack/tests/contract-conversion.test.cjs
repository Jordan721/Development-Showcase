const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function setup() {
  const context = vm.createContext({
    window: {}, localStorage: {getItem: () => null}, document: {addEventListener() {}},
    escHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  });
  for (const file of ['core/state.js', 'features/job-workspace.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript', file), 'utf8'), context);
  }
  return context;
}

test('conversion summaries escape entered terms and distinguish possible pay from converted pay', () => {
  const c = setup();
  const job = {jobType:'Contract-to-hire', salary:'$40 / hour', contractConversion:{status:'potential', jobType:'Full-time', salary:'$100,000 / year', notes:'<script>bad</script>'}};
  const html = c.jobContractConversionTool(job);
  assert.match(html, /Original terms: Contract-to-hire · \$40 \/ hour/);
  assert.match(html, /Expected \/ agreed conversion pay/);
  assert.match(html, /Potential \/ expected/);
  assert.match(html, /&lt;script&gt;bad&lt;\/script&gt;/);
  assert.ok(!html.includes('<script>'));
  job.contractConversion.status = 'converted';
  assert.match(c.jobContractConversionTool(job), /Actual conversion date/);
  assert.equal(c.jobContractConversionTool({}), '');
});

test('older jobs and malformed conversion imports do not create assumed terms or invalid dates', () => {
  const c = setup();
  for (const value of [null, undefined, [], 'converted', {status:'guaranteed',jobType:42,date:'2027-02-30',salary:123}]) {
    assert.equal(c.normalizeContractConversion(value), null);
  }
  assert.equal(c.isContractConversionDate('2028-02-29'), true);
  assert.equal(c.isContractConversionDate('2027-02-29'), false);
  assert.equal(c.normalizeContractConversion({status:'offered'}).salary, '');
});
