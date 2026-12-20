const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const app = vm.createContext({ URL });
  for (const file of ['profile-links', 'application-helper']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript/features', file + '.js'), 'utf8'), app);
  }
  return app;
}

test('required documents need readiness and required links need valid saved URLs', () => {
  const app = setup();
  const job = { applicationMaterials: {
    resume: { requirement: 'required', ready: false },
    coverLetter: { requirement: 'optional' },
    linkedin: { requirement: 'required' },
    github: { requirement: 'required', ready: true },
    portfolio: { requirement: 'required' }
  } };
  assert.deepEqual(Array.from(app.applicationMissingItems(job, { links: {
    linkedin: 'linkedin.com/in/alex', github: 'javascript:alert(1)', portfolio: ''
  } })), ['Résumé', 'GitHub', 'Portfolio']);
  job.applicationMaterials.resume.ready = true;
  assert.deepEqual(Array.from(app.applicationMissingItems(job, { links: {
    linkedin: 'linkedin.com/in/alex', github: 'github.com/alex', portfolio: 'example.com'
  } })), []);
});

test('older jobs and malformed item values default to no requirements', () => {
  const app = setup();
  assert.deepEqual(Array.from(app.applicationMissingItems({}, {})), []);
  assert.equal(app.applicationItemState({ applicationMaterials: { resume: { requirement: 'unknown', ready: 'true' } } }, 'resume').ready, false);
  assert.equal(app.applicationItemState({ applicationMaterials: { resume: { requirement: 'unknown' } } }, 'resume').requirement, '');
});
