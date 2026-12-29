const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function workspace() {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const elements = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, {
    value: '', dataset: {}, style: {}, hidden: true, textContent: '', setAttribute() {}, focus() {}, replaceChildren() {}
  }]));
  const storage = new Map();
  let failKey;
  let quota = Infinity;
  let closed = false;
  const context = vm.createContext({
    console: { error() {} }, URL,
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem(key, value) {
        if (key === failKey) throw Object.assign(new Error('Full'), { name: 'QuotaExceededError' });
        const size = [...storage].reduce((sum, [storedKey, storedValue]) => sum + (storedKey === key ? 0 : storedValue.length), value.length);
        if (size > quota) throw Object.assign(new Error('Full'), { name: 'QuotaExceededError' });
        storage.set(key, value);
      }
    },
    document: { getElementById: id => elements[id], querySelector: () => ({ click() {} }), querySelectorAll: () => [] },
    FileReader: class {
      readAsText(file) { this.onload({ target: { result: file.text } }); }
    },
    setTimeout() {}
  });
  for (const file of ['data/catalog.js', 'core/utils.js', 'core/state.js', 'views/board.js', 'features/smart-paste.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'javascript', file), 'utf8'), context, { filename: file });
  }
  context.window = context;
  context.document.addEventListener = () => {};
  vm.runInContext(fs.readFileSync(path.join(root, 'javascript/features/features.js'), 'utf8'), context);
  context.onClose = () => { closed = true; };
  vm.runInContext('toast=()=>{}; closeModal=onClose; renderView=()=>{}; checkMilestoneToast=()=>{}; openJobDetail=()=>{}; reanalyzeAllJobs=()=>{}', context);
  elements['job-role'].value = 'Software Engineer';
  elements['job-company'].value = 'Example Company';
  elements['job-stage'].value = 'saved';
  elements['job-description'].value = 'Requirements: JavaScript and Python required. 3+ years of experience.';
  return {
    context, elements, storage,
    limitStorage(size) { quota = size; },
    failAt(key) { failKey = key; },
    save() { vm.runInContext('saveJob()', context); },
    jobs() { return JSON.parse(vm.runInContext('JSON.stringify(state.jobs)', context)); },
    get closed() { return closed; }
  };
}

test('application resume copy survives vault deletion, edits, and backup normalization', () => {
  const app = workspace();
  vm.runInContext(`state.resumes = [{id:'r1', name:'Submitted.txt', fileType:'txt', size:5, dataUrl:'data:text/plain;base64,SGVsbG8='}]`, app.context);
  app.elements['job-resume-vault-select'].value = 'r1';
  app.save();
  const original = app.jobs()[0];
  assert.equal(original.resumeSnapshot.name, 'Submitted.txt');
  vm.runInContext(`state.resumes[0].name = 'Renamed.txt'; state.resumes[0].dataUrl = 'data:text/plain;base64,Qnll'; state.resumes = []`, app.context);
  app.elements['job-edit-id'].value = original.id;
  app.elements['job-resume-vault-select'].value = '';
  app.save();
  assert.deepEqual(app.jobs()[0].resumeSnapshot, original.resumeSnapshot);
  const restored = JSON.parse(vm.runInContext('JSON.stringify(_normalizeJob(state.jobs[0]))', app.context));
  assert.deepEqual(restored.resumeSnapshot, original.resumeSnapshot);
});

test('older applications require explicit capture and invalid document URLs are rejected', () => {
  const app = workspace();
  assert.equal(vm.runInContext(`applicationResumeForSave({id:'old'}, {fileType:'txt', dataUrl:'data:text/plain;base64,SGVsbG8='})`, app.context), null);
  assert.equal(vm.runInContext(`createApplicationResumeSnapshot({fileType:'pdf', dataUrl:'javascript:alert(1)'})`, app.context), null);
  assert.equal(vm.runInContext(`_normalizeJob({resumeSnapshot:{fileType:'pdf',dataUrl:'https://example.com/file.pdf'}}).resumeSnapshot`, app.context), null);
});

test('linked resume and version survive saving and backup normalization', () => {
  const app = workspace();
  vm.runInContext('state.resumes = [{ id: "resume-1", name: "Engineering v2.pdf" }]', app.context);
  app.elements['job-resume-vault-select'].value = 'resume-1';
  app.elements['job-resume-version'] = { value: 'Backend focus v2' };
  app.save();
  const job = app.jobs()[0];
  assert.equal(job.resumeVaultId, 'resume-1');
  assert.equal(job.resumeFileName, 'Engineering v2.pdf');
  assert.equal(job.resumeVersion, 'Backend focus v2');
  app.context.savedJob = job;
  const normalized = vm.runInContext('_normalizeJob(savedJob)', app.context);
  assert.equal(normalized.resumeVaultId, job.resumeVaultId);
  assert.equal(normalized.resumeFileName, job.resumeFileName);
  assert.equal(normalized.resumeVersion, job.resumeVersion);
});

test('contract-to-hire conversion saves separately, reloads, and survives backup normalization', () => {
  const app = workspace();
  app.elements['job-type'].value = 'Contract-to-hire';
  app.elements['job-salary'].value = '40/hr';
  app.elements['job-pay-period'].value = 'hour';
  app.elements['job-conversion-status'].value = 'potential';
  app.elements['job-conversion-type'].value = 'Full-time';
  app.elements['job-conversion-salary'].value = '90-110k';
  app.elements['job-conversion-period'].value = 'year';
  app.elements['job-conversion-date'].value = '2027-06-01';
  app.elements['job-conversion-notes'].value = 'Subject to team headcount';
  app.save();
  vm.runInContext('load()', app.context);
  const job = app.jobs()[0];
  assert.equal(job.jobType, 'Contract-to-hire');
  assert.equal(job.salary, '$40 / hour');
  assert.equal(job.stage, 'saved');
  assert.deepEqual(job.contractConversion, {status:'potential', jobType:'Full-time', salary:'$90,000 – $110,000 / year', date:'2027-06-01', notes:'Subject to team headcount'});
  const normalized = vm.runInContext('_normalizeJob(state.jobs[0])', app.context);
  assert.equal(normalized.contractConversion.salary, job.contractConversion.salary);
  app.elements['job-edit-id'].value = job.id;
  app.elements['job-conversion-status'].value = 'converted';
  app.save();
  assert.equal(app.jobs()[0].contractConversion.status, 'converted');
  assert.equal(app.jobs()[0].salary, job.salary);
  assert.equal(app.jobs()[0].jobType, job.jobType);
  vm.runInContext('resetContractConversion(state.jobs[0])', app.context);
  assert.equal(app.elements['job-conversion-period'].value, 'year');
  vm.runInContext('resetContractConversion(null)', app.context);
  assert.equal(app.elements['job-conversion-status'].value, '');
  assert.equal(app.elements['job-conversion-salary'].value, '');
  assert.equal(app.elements['job-conversion-section'].open, false);
});

test('invalid conversion dates block saving and failed saves keep conversion edits for retry', () => {
  const app = workspace();
  app.elements['job-conversion-date'].value = '2027-02-30';
  app.save();
  assert.equal(app.jobs().length, 0);
  app.elements['job-conversion-date'].value = '2027-02-28';
  app.elements['job-conversion-salary'].value = '100k';
  app.elements['job-conversion-period'].value = 'year';
  app.failAt('pt_jobs');
  app.save();
  assert.equal(app.jobs().length, 0);
  assert.equal(app.elements['job-conversion-salary'].value, '100k');
  app.failAt(null);
  app.save();
  assert.equal(app.jobs()[0].contractConversion.salary, '$100,000 / year');
});

test('conversion pay detects explicit units and respects the reviewed pay-period selection', () => {
  const app = workspace();
  app.elements['job-conversion-salary'].value = '$45/hr';
  app.elements['job-conversion-period'].value = 'year';
  vm.runInContext('updateConversionSalaryPreview(true)', app.context);
  assert.equal(app.elements['job-conversion-period'].value, 'hour');
  app.elements['job-conversion-period'].value = 'day';
  vm.runInContext('updateConversionSalaryPreview()', app.context);
  assert.match(app.elements['job-conversion-salary-preview'].textContent, /\$45 \/ day/);
  app.save();
  assert.equal(app.jobs()[0].contractConversion.salary, '$45 / day');
});

test('CSV conversion columns import and old CSV updates retain existing conversion terms', () => {
  const app = workspace();
  app.context.csv = 'Role,Company,Job Type,Salary,Conversion Status,Conversion Job Type,Conversion Salary,Conversion Date,Conversion Notes\nEngineer,Example,Contract-to-hire,$40/hr,potential,Full-time,100k/year,2027-06-01,Review required';
  vm.runInContext('_importFromCSV(csv)', app.context);
  assert.equal(app.jobs()[0].contractConversion.jobType, 'Full-time');
  app.context.csv = 'Role,Company,Job Type,Salary\nEngineer,Example,Contract-to-hire,$45/hr';
  vm.runInContext('_importFromCSV(csv)', app.context);
  assert.equal(app.jobs().length, 1);
  assert.equal(app.jobs()[0].contractConversion.salary, '100k/year');
  assert.equal(app.jobs()[0].salary, '$45/hr');
  let exported;
  app.context.Blob = class { constructor(parts) { exported = parts.join(''); } };
  app.context.URL = { createObjectURL: () => 'blob:export', revokeObjectURL() {} };
  app.context.document.createElement = () => ({click() {}});
  vm.runInContext('exportCSV()', app.context);
  const restored = workspace();
  restored.context.csv = exported;
  vm.runInContext('_importFromCSV(csv)', restored.context);
  assert.deepEqual(restored.jobs()[0].contractConversion, app.jobs()[0].contractConversion);
});

test('a complete job is analyzed and persisted', () => {
  const app = workspace();
  app.save();
  assert.equal(JSON.parse(vm.runInContext('unpackStorageValue(localStorage.getItem("pt_jobs"))', app.context)).length, 1);
  assert.ok(app.jobs()[0].requirements.length);
  assert.equal(app.closed, true);
});

test('work arrangement choices follow loaded values and changing to remote clears office days', () => {
  const app = workspace();
  const choices = ['', 'Remote', 'Hybrid', 'On-site', 'Remote / Hybrid', 'Hybrid / On-site', 'Flexible']
    .map(value => ({ value, checked: false }));
  app.context.document.querySelectorAll = () => choices;
  app.elements['job-hybrid-days-group'].style = {};
  app.elements['job-hybrid-days'].value = 'Mon, Wed';

  for (const value of choices.map(choice => choice.value)) {
    app.elements['job-work-type'].value = value;
    vm.runInContext('updateHybridDaysVisibility(false)', app.context);
    assert.deepEqual(choices.filter(choice => choice.checked).map(choice => choice.value), [value]);
    assert.equal(app.elements['job-hybrid-days'].value, 'Mon, Wed');
  }

  app.elements['job-work-type'].value = 'Hybrid';
  vm.runInContext('updateHybridDaysVisibility(true)', app.context);
  assert.equal(app.elements['job-hybrid-days-group'].style.display, '');
  app.elements['job-work-type'].value = 'Remote';
  vm.runInContext('updateHybridDaysVisibility(true)', app.context);
  assert.equal(app.elements['job-hybrid-days-group'].style.display, 'none');
  assert.equal(app.elements['job-hybrid-days'].value, '');
  app.save();
  assert.equal(app.jobs()[0].workType, 'Remote');
  assert.equal(app.jobs()[0].hybridDays, '');
});

test('primary and additional locations persist and location edits invalidate map coordinates', () => {
  const app = workspace();
  app.elements['job-location'].value = 'New York, NY';
  app.elements['job-additional-locations'].value = 'Boston, MA\nToronto, ON, Canada\nnew york, ny';
  app.save();
  vm.runInContext('load()', app.context);
  const [job] = app.jobs();
  assert.equal(job.location, 'New York, NY');
  assert.deepEqual(job.additionalLocations, ['Boston, MA', 'Toronto, ON, Canada']);

  vm.runInContext('state.jobs[0].coords = [{ label: "New York, NY", lat: 40, lng: -74 }]', app.context);
  app.elements['job-edit-id'].value = job.id;
  app.elements['job-location'].value = 'Boston, MA';
  app.elements['job-additional-locations'].value = 'New York, NY\nToronto, ON, Canada';
  app.save();
  assert.equal(app.jobs()[0].location, 'Boston, MA');
  assert.deepEqual(app.jobs()[0].additionalLocations, ['New York, NY', 'Toronto, ON, Canada']);
  assert.equal(app.jobs()[0].coords, undefined);
});

test('CSV imports support labeled primary and additional locations and legacy location lists', () => {
  const app = workspace();
  app.context.csv = 'Role,Company,Location,Additional Locations\nEngineer,Example,"New York, NY","Boston, MA\nToronto, ON, Canada"';
  vm.runInContext('_importFromCSV(csv)', app.context);
  assert.equal(app.jobs()[0].location, 'New York, NY');
  assert.deepEqual(app.jobs()[0].additionalLocations, ['Boston, MA', 'Toronto, ON, Canada']);

  app.context.csv = 'Role,Company,Location\nAnalyst,Example,"Austin, TX, Seattle, WA"';
  vm.runInContext('_importFromCSV(csv)', app.context);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(getJobLocations(state.jobs[1]))', app.context)), ['Austin, TX', 'Seattle, WA']);
});

test('the original smart-pasted posting is saved separately from an edited description', () => {
  const app = workspace();
  app.elements['job-smart-paste-original'].value = 'Original posting with title, company, metadata and footer.';
  app.save();
  assert.equal(app.jobs()[0].postingSnapshot.text, app.elements['job-smart-paste-original'].value);
  assert.match(app.jobs()[0].description, /JavaScript/);
});

test('saving without review fills labeled details and preserves manual values', () => {
  const app = workspace();
  app.elements['job-role'].value = '';
  app.elements['smart-paste-input'].value = 'Job title: Developer\nCompany: Other Co\nEmployment type: Full-time\nLocation: Boston, MA\nWork arrangement: Hybrid';
  app.save();
  const [job] = app.jobs();
  assert.equal(job.role, 'Developer');
  assert.equal(job.company, 'Example Company');
  assert.equal(job.jobType, 'Full-time');
  assert.equal(job.location, 'Boston, MA');
  assert.equal(job.workType, 'Hybrid');
  assert.equal(job.postingSnapshot.text, app.elements['smart-paste-input'].value);
  assert.match(job.description, /JavaScript/);
});

test('saving reads labeled details from the description and skips ambiguous suggestions', () => {
  const app = workspace();
  app.elements['job-description'].value = 'Location: Boston, MA\nLocation: Seattle, WA\nJob type: Contract\nOur full-time staff will support you.';
  app.save();
  assert.equal(app.jobs()[0].jobType, 'Contract');
  assert.equal(app.jobs()[0].location, '');
  assert.equal(app.jobs()[0].seniority || '', '');
});

test('saving respects the details omitted from an applied review', () => {
  const app = workspace();
  app.elements['smart-paste-input'].value = 'Location: Boston, MA\nJob type: Contract';
  app.elements['job-smart-paste-original'].value = app.elements['smart-paste-input'].value;
  app.save();
  assert.equal(app.jobs()[0].location, '');
  assert.equal(app.jobs()[0].jobType || '', '');
});

test('failed storage preserves the form and retry adds only one job', () => {
  const app = workspace();
  app.failAt('pt_jobs');
  app.save();
  app.save();
  assert.equal(app.closed, false);
  assert.equal(app.jobs().length, 0);
  assert.equal(app.elements['job-save-error'].hidden, false);
  assert.match(app.elements['job-save-error'].textContent, /storage is full/);
  assert.match(app.elements['job-description'].value, /JavaScript/);
  app.failAt(undefined);
  app.save();
  assert.equal(app.jobs().length, 1);
  assert.equal(app.elements['job-save-error'].hidden, true);
});

test('a later workspace failure does not leave an already saved job open for retry', () => {
  const app = workspace();
  app.failAt('pt_profile');
  app.save();
  assert.equal(app.closed, true);
  assert.equal(JSON.parse(vm.runInContext('unpackStorageValue(localStorage.getItem("pt_jobs"))', app.context)).length, 1);
});

test('analysis errors are shown inside the form', () => {
  const app = workspace();
  vm.runInContext('analyzeJobForRole=()=>{throw new Error("Analysis failed")}', app.context);
  app.save();
  assert.equal(app.closed, false);
  assert.equal(app.jobs().length, 0);
  assert.equal(app.elements['job-save-error'].hidden, false);
  assert.match(app.elements['job-save-error'].textContent, /Could not save/);
});

for (const format of ['json', 'csv']) {
  test(`jobs can be added and updated immediately after a ${format} import`, () => {
    const app = workspace();
    app.context.importFile = {
      name: `backup.${format}`,
      text: format === 'json'
        ? JSON.stringify({ jobs: [{ id: 'imported', role: 'Developer', company: 'Imported Co', stage: 'saved' }] })
        : 'Role,Company,Stage\nDeveloper,Imported Co,Saved'
    };
    vm.runInContext('importData(importFile)', app.context);
    assert.equal(app.jobs().length, 1);
    app.save();
    assert.equal(app.jobs().length, 2);
    app.elements['job-edit-id'].value = app.jobs()[0].id;
    app.elements['job-role'].value = 'Updated Developer';
    app.save();
    assert.equal(app.jobs().length, 2);
    assert.equal(app.jobs()[0].role, 'Updated Developer');
    assert.equal(JSON.parse(vm.runInContext('unpackStorageValue(localStorage.getItem("pt_jobs"))', app.context))[0].role, 'Updated Developer');
    assert.equal(app.elements['job-save-error'].hidden, true);
  });
}

test('invalid submission after import does not change an imported job', () => {
  const app = workspace();
  app.context.importFile = { name: 'backup.json', text: JSON.stringify({ jobs: [
    { id: 'imported', role: 'Developer', company: 'Imported Co', deadline: '2026-12-01' }
  ] }) };
  vm.runInContext('importData(importFile)', app.context);
  const before = app.storage.get('pt_jobs');
  app.elements['job-role'].value = '';
  app.save();
  assert.equal(app.closed, false);
  assert.equal(app.storage.get('pt_jobs'), before);
  assert.equal(app.jobs()[0].deadline, '2026-12-01');
});
test('storage compression preserves Unicode, escapes, and repeated strings', () => {
  const app = workspace();
  for (const value of ['', 'short', '\x01'.repeat(100), '漢字 🧑🏽‍💻 résumé '.repeat(1000), 'abcde'.repeat(20000)]) {
    app.context.value = value;
    assert.equal(vm.runInContext('unpackStorageValue(packStorageValue(value))', app.context), value);
  }
});

test('full storage is compacted so adding and editing jobs can continue without reload', () => {
  const app = workspace();
  const resumes = JSON.stringify([{ id: 'resume', dataUrl: 'data:application/pdf;base64,' + 'abcdef0123456789'.repeat(2000) }]);
  app.storage.set('pt_resumes', resumes);
  vm.runInContext('state.resumes = JSON.parse(localStorage.getItem("pt_resumes"))', app.context);
  app.limitStorage(resumes.length + 100);
  app.save();
  assert.equal(app.closed, true);
  assert.equal(app.jobs().length, 1);
  assert.ok(app.storage.get('pt_resumes').length < resumes.length);
  assert.equal(vm.runInContext('unpackStorageValue(localStorage.getItem("pt_resumes"))', app.context), resumes);
  app.elements['job-edit-id'].value = app.jobs()[0].id;
  app.elements['job-role'].value = 'Updated after compaction';
  app.save();
  assert.equal(app.jobs()[0].role, 'Updated after compaction');
  vm.runInContext('load()', app.context);
  assert.equal(app.jobs()[0].role, 'Updated after compaction');
  assert.equal(vm.runInContext('JSON.stringify(state.resumes)', app.context), resumes);
});
test('saving and deleting jobs skips compression and writes for unchanged vault files', () => {
  const app = workspace();
  vm.runInContext(`
    state.resumes = [{ id: 'resume', dataUrl: 'data:application/pdf;base64,' + 'abcdef'.repeat(100000) }];
    state.coverLetters = [{ id: 'letter', dataUrl: 'data:application/pdf;base64,' + 'uvwxyz'.repeat(100000) }];
    for (const key of ['pt_resumes', 'pt_cover_letters']) {
      const value = JSON.stringify(key === 'pt_resumes' ? state.resumes : state.coverLetters);
      localStorage.setItem(key, packStorageValue(value));
    }
    const originalPack = packStorageValue;
    const originalSet = localStorage.setItem;
    packCalls = 0;
    writtenKeys = [];
    packStorageValue = value => { packCalls++; return originalPack(value); };
    localStorage.setItem = (key, value) => { writtenKeys.push(key); originalSet(key, value); };
  `, app.context);
  app.save();
  assert.equal(vm.runInContext('packCalls', app.context), 0);
  assert.equal(vm.runInContext('writtenKeys.includes("pt_resumes") || writtenKeys.includes("pt_cover_letters")', app.context), false);
  vm.runInContext('writtenKeys = []; state.jobs = []; save()', app.context);
  assert.equal(vm.runInContext('packCalls', app.context), 0);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(writtenKeys)', app.context)), ['pt_jobs', 'pt_backup_changes']);
  vm.runInContext('state.resumes[0].name = "Renamed"; save()', app.context);
  assert.equal(vm.runInContext('JSON.parse(unpackStorageValue(localStorage.getItem("pt_resumes")))[0].name', app.context), 'Renamed');
  assert.equal(vm.runInContext('packCalls', app.context), 1);
});

test('cached writes detect storage changes made by another tab', () => {
  const app = workspace();
  app.save();
  app.storage.set('pt_jobs', '[]');
  vm.runInContext('save()', app.context);
  assert.equal(JSON.parse(vm.runInContext('unpackStorageValue(localStorage.getItem("pt_jobs"))', app.context)).length, 1);
});

function largeResume() {
  // Nonrepeating file-like bytes: a repeated placeholder would hide the bug
  // behind the existing text compressor rather than exercise file sharing.
  const bytes = Buffer.alloc(90000);
  let seed = 0x12345678;
  for (let i = 0; i < bytes.length; i++) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    bytes[i] = seed & 255;
  }
  return {id:'shared-resume',name:'Submitted.pdf',fileType:'pdf',size:bytes.length,
    dataUrl:'data:application/pdf;base64,' + bytes.toString('base64')};
}

function seedResume(app, file = largeResume()) {
  app.context.file = { ...file };
  vm.runInContext('state.resumes = [file]; localStorage.setItem("pt_resumes", JSON.stringify(state.resumes))', app.context);
  app.elements['job-resume-vault-select'].value = file.id;
  return file;
}

test('many applications share one incompressible resume under a quota that cannot hold two file copies', () => {
  const app = workspace();
  const file = seedResume(app);
  app.limitStorage(file.dataUrl.length + 70000);
  for (let i = 0; i < 12; i++) {
    app.elements['job-role'].value = 'Engineer ' + i;
    app.save();
    assert.equal(app.jobs().length, i + 1);
    assert.equal(app.elements['job-save-error'].hidden, true);
  }
  const storedJobs = JSON.parse(vm.runInContext('unpackStorageValue(localStorage.getItem("pt_jobs"))', app.context));
  assert.equal(storedJobs[0].resumeSnapshot.dataUrl, '');
  assert.equal(new Set(storedJobs.map(job => job.resumeSnapshot._ptResumeDocument)).size, 1);
  assert.ok(app.storage.get('pt_jobs').length < file.dataUrl.length / 2);
  const storedVault = vm.runInContext('unpackStorageValue(localStorage.getItem("pt_resumes"))', app.context);
  assert.equal(storedVault.split(file.dataUrl).length - 1, 1);
  vm.runInContext('load()', app.context);
  assert.equal(app.jobs().length, 12);
  assert.ok(app.jobs().every(job => job.resumeSnapshot.dataUrl === file.dataUrl));
  assert.equal(vm.runInContext('state.resumes.length', app.context), 1);
});

test('legacy inline application copies are shared on load without dropping their original labels', () => {
  const app = workspace();
  const file = seedResume(app);
  const jobs = Array.from({length:4}, (_, index) => ({id:'old-' + index,role:'Developer',company:'Example',stage:'applied',
    resumeSnapshot:{...file,name:'Submitted version ' + index,capturedAt:'2026-12-01T00:00:00.000Z'}}));
  const legacy = JSON.stringify(jobs);
  app.storage.set('pt_jobs', legacy);
  app.limitStorage(legacy.length + JSON.stringify([file]).length);
  vm.runInContext('load()', app.context);
  assert.equal(app.jobs().length, 4);
  assert.equal(app.jobs()[3].resumeSnapshot.name, 'Submitted version 3');
  assert.equal(app.jobs()[3].resumeSnapshot.dataUrl, file.dataUrl);
  assert.ok(app.storage.get('pt_jobs').length < legacy.length / 4);
  vm.runInContext('load()', app.context);
  assert.equal(app.jobs()[0].resumeSnapshot.capturedAt, '2026-12-01T00:00:00.000Z');
});

test('vault replacement and deletion preserve original copies and orphan bytes are reclaimed after job deletion', () => {
  const app = workspace();
  const original = seedResume(app);
  app.save();
  vm.runInContext('state.resumes[0].name="Renamed.pdf"; state.resumes[0].dataUrl="data:application/pdf;base64,TmV3"; save()', app.context);
  app.save();
  vm.runInContext('state.resumes=[]; save(); load()', app.context);
  assert.equal(vm.runInContext('state.resumes.length', app.context), 0);
  assert.equal(app.jobs()[0].resumeSnapshot.dataUrl, original.dataUrl);
  assert.equal(app.jobs()[0].resumeSnapshot.name, original.name);
  assert.equal(app.jobs()[1].resumeSnapshot.dataUrl, 'data:application/pdf;base64,TmV3');
  vm.runInContext('state.jobs.splice(0,1); save(); load()', app.context);
  assert.equal(app.jobs().length, 1);
  assert.ok(!vm.runInContext('unpackStorageValue(localStorage.getItem("pt_resumes"))', app.context).includes(original.dataUrl));
  assert.equal(app.jobs()[0].resumeSnapshot.dataUrl, 'data:application/pdf;base64,TmV3');
});

test('a failed snapshot replacement leaves persisted applications readable and a later failure does not duplicate a saved job', () => {
  const app = workspace();
  const original = seedResume(app);
  app.save();
  const job = app.jobs()[0];
  app.context.file = { ...original, dataUrl:'data:application/pdf;base64,TmV3' };
  vm.runInContext('state.resumes=[file]; state.jobs[0].resumeSnapshot=createApplicationResumeSnapshot(file)', app.context);
  app.failAt('pt_jobs');
  assert.throws(() => vm.runInContext('save()', app.context));
  assert.equal(vm.runInContext('readStoredJobs()[0].resumeSnapshot.dataUrl', app.context), original.dataUrl);
  app.failAt(undefined);
  vm.runInContext('load()', app.context);
  assert.equal(app.jobs()[0].id, job.id);
  assert.equal(app.jobs()[0].resumeSnapshot.dataUrl, original.dataUrl);
  app.failAt('pt_profile');
  // Force a changed profile so the intentionally failed write is attempted.
  vm.runInContext('state.profile.summary="Unsaved profile edit"', app.context);
  app.save();
  assert.equal(app.jobs().length, 2);
  assert.equal(app.closed, true);
  assert.equal(vm.runInContext('readStoredJobs().length', app.context), 2);
});

test('application copies without a vault file deduplicate within jobs and remain self-contained in JSON backups', () => {
  const app = workspace();
  const file = largeResume();
  app.context.file = file;
  vm.runInContext(`state.jobs=[{id:'one',role:'Engineer',company:'A',stage:'applied',resumeSnapshot:createApplicationResumeSnapshot(file)},
    {id:'two',role:'Engineer',company:'B',stage:'applied',resumeSnapshot:createApplicationResumeSnapshot(file)}]; save(); load()`, app.context);
  assert.ok(app.jobs().every(job => job.resumeSnapshot.dataUrl === file.dataUrl));
  const stored = JSON.parse(vm.runInContext('unpackStorageValue(localStorage.getItem("pt_jobs"))', app.context));
  assert.equal(stored[1].resumeSnapshot._ptResumeSnapshot, 0);
  let exported;
  app.context.Blob = class { constructor(parts) { exported = parts.join(''); } };
  app.context.URL = {createObjectURL:()=> 'blob:backup',revokeObjectURL() {}};
  app.context.document.createElement = () => ({click() {}});
  vm.runInContext('exportData()', app.context);
  const backup = JSON.parse(exported);
  assert.ok(backup.jobs.every(job => job.resumeSnapshot.dataUrl === file.dataUrl));
  assert.ok(!exported.includes('_ptResumeSnapshot'));
  const restored = workspace();
  restored.context.importFile = {name:'backup.json',text:exported};
  vm.runInContext('importData(importFile); load()', restored.context);
  assert.equal(restored.jobs()[1].resumeSnapshot.dataUrl, file.dataUrl);
});
