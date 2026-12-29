const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const storage = new Map();
  let failKey;
  const context = vm.createContext({
    console, Blob, atob, URL, setTimeout,
    localStorage: {getItem:key => storage.get(key) ?? null, setItem(key, value) {
      if (key === failKey) throw Object.assign(new Error('Full'), {name:'QuotaExceededError'});
      storage.set(key, value);
    }, removeItem:key => storage.delete(key)},
    document:{getElementById:()=>null},
  });
  for (const file of ['data/catalog.js','core/utils.js','core/state.js','views/resume.js','features/resume-recovery.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript', file), 'utf8'), context);
  }
  const file = {id:'resume',name:'Engineer.txt',fileType:'txt',size:42,
    dataUrl:'data:text/plain;base64,' + Buffer.from('Software Engineer\nJavaScript SQL testing').toString('base64')};
  context.file = file;
  return {context, storage, file, failAt(key) {failKey = key;}, run:code => vm.runInContext(code, context)};
}

test('recovering a deleted vault file restores exact missing links and keeps existing copies and other versions', () => {
  const app = setup();
  app.run(`state.resumes=[{...file,id:'other',dataUrl:'data:text/plain;base64,T3RoZXI='}];
    state.jobs=[{id:'one',role:'Engineer',company:'A',stage:'applied',resumeVaultId:'deleted',resumeSnapshot:createApplicationResumeSnapshot(file)},
      {id:'two',role:'Engineer',company:'B',stage:'applied',resumeVaultId:'other',resumeSnapshot:createApplicationResumeSnapshot(file)}]; save()`);
  const originalCopy = app.run('JSON.stringify(state.jobs[0].resumeSnapshot)');
  assert.equal(app.run('recoverableApplicationResumes().length'), 1);
  const result = app.run('recoverApplicationResume(file.dataUrl)');
  assert.equal(result.restored, true);
  assert.equal(result.relinked, 1);
  assert.equal(app.run('state.resumes.length'), 2);
  assert.equal(app.run('state.jobs[0].resumeVaultId'), app.run('state.resumes[0].id'));
  assert.equal(app.run('state.jobs[1].resumeVaultId'), 'other');
  assert.equal(app.run('JSON.stringify(state.jobs[0].resumeSnapshot)'), originalCopy);
  app.run('load()');
  assert.equal(app.run('state.jobs[0].resumeSnapshot.dataUrl'), app.file.dataUrl);
  assert.equal(app.run('recoverableApplicationResumes().length'), 0);
  assert.throws(() => app.run('recoverApplicationResume(file.dataUrl)'), /No recoverable/);
});

test('recovery reuses identical vault bytes and cannot recreate a truly deleted file', () => {
  const app = setup();
  app.run(`state.resumes=[file]; state.jobs=[{id:'job',role:'Engineer',company:'A',stage:'applied',resumeSnapshot:createApplicationResumeSnapshot(file)}]`);
  const result = app.run('recoverApplicationResume(file.dataUrl)');
  assert.equal(result.restored, false);
  assert.equal(app.run('state.resumes.length'), 1);
  assert.equal(app.run('state.jobs[0].resumeVaultId'), 'resume');
  app.run('state.jobs[0].resumeSnapshot=null; state.resumes=[]');
  assert.equal(app.run('recoverableApplicationResumes().length'), 0);
  assert.throws(() => app.run('recoverApplicationResume(file.dataUrl)'), /No recoverable/);
});

test('matching separates exact copies from content guesses and protects other saved versions', () => {
  const app = setup();
  app.run(`state.resumes=[file]; state.jobs=[
    {id:'exact',company:'A',role:'Engineer',stage:'applied',resumeSnapshot:createApplicationResumeSnapshot(file)},
    {id:'guess',company:'B',role:'Software Engineer',stage:'applied',matched:['JavaScript','SQL'],missing:['Python']},
    {id:'name',company:'C',role:'Developer',stage:'applied',resumeFileName:'Engineer.txt'},
    {id:'other',company:'D',role:'Engineer',stage:'applied',resumeSnapshot:{...createApplicationResumeSnapshot(file),dataUrl:'data:text/plain;base64,T3RoZXI='}},
    {id:'saved',company:'E',role:'Engineer',stage:'saved'}]`);
  const rows = app.run(`buildResumeJobMatches(file, 'Software Engineer JavaScript SQL')`);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].job.id, 'exact');
  assert.equal(rows[0].exact, true);
  assert.equal(rows.find(row => row.job.id === 'guess').hits.length, 2);
  assert.match(rows.find(row => row.job.id === 'guess').evidence, /Content suggestion/);
  assert.match(rows.find(row => row.job.id === 'name').evidence, /Filename matches only/);
  assert.equal(rows.find(row => row.job.id === 'other').eligible, false);
  assert.equal(app.run(`buildResumeJobMatches(file, '').find(row=>row.job.id==='guess').hits.length`), 0);
});

test('reviewed attachment targets only chosen applications and records confirmation instead of inventing history', () => {
  const app = setup();
  app.run(`state.resumes=[file]; state.jobs=[{id:'chosen',company:'A',role:'Engineer',stage:'applied'},
    {id:'untouched',company:'B',role:'Engineer',stage:'applied'}]`);
  const result = app.run(`attachReviewedResume(file.id,['chosen'],file.dataUrl)`);
  assert.equal(result.attached, 1);
  assert.equal(app.run('state.jobs[0].resumeSnapshot.dataUrl'), app.file.dataUrl);
  assert.equal(app.run('state.jobs[0].resumeAssociation.source'), 'user-confirmed');
  assert.equal(app.run('state.jobs[1].resumeVaultId'), undefined);
  assert.throws(() => app.run(`attachReviewedResume(file.id,['chosen'],file.dataUrl)`), /changed or already/);
  assert.throws(() => app.run(`attachReviewedResume(file.id,['untouched'],'different file')`), /changed after review/);
  app.run('load()');
  assert.equal(app.run('state.jobs[0].resumeSnapshot.dataUrl'), app.file.dataUrl);
});

test('failed recovery and attachment restore the previous in-memory links and vault', () => {
  const app = setup();
  app.run(`state.resumes=[]; state.jobs=[{id:'job',company:'A',role:'Engineer',stage:'applied',resumeSnapshot:createApplicationResumeSnapshot(file)}]; save()`);
  app.failAt('pt_jobs');
  assert.throws(() => app.run('recoverApplicationResume(file.dataUrl)'), /Full/);
  assert.equal(app.run('state.resumes.length'), 0);
  assert.equal(app.run('state.jobs[0].resumeVaultId'), undefined);
  app.failAt(undefined);
  app.run('state.resumes=[file]; state.jobs[0].resumeSnapshot=null; save()');
  app.failAt('pt_jobs');
  assert.throws(() => app.run(`attachReviewedResume(file.id,['job'])`), /Full/);
  assert.equal(app.run('state.jobs[0].resumeSnapshot'), null);
  assert.equal(app.run('state.jobs[0].resumeVaultId'), undefined);
});

test('a later storage failure reports a saved association without encouraging a duplicate retry', () => {
  const app = setup();
  app.run(`state.resumes=[file]; state.jobs=[{id:'job',company:'A',role:'Engineer',stage:'applied'}]; save(); state.profile.summary='Changed'`);
  app.failAt('pt_profile');
  const result = app.run(`attachReviewedResume(file.id,['job'])`);
  assert.match(result.warning, /Resume changes saved/);
  assert.equal(app.run('readStoredJobs()[0].resumeVaultId'), 'resume');
});

test('TXT reading uses the selected file and result rows escape resume/job text', async () => {
  const app = setup();
  assert.equal(await app.run('readResumeForAssociations(file)'), 'Software Engineer\nJavaScript SQL testing');
  app.run(`state.resumes=[file]; state.jobs=[{id:'job',company:'<img onerror=bad()>',role:'Engineer',stage:'applied'}]`);
  const html = app.run(`resumeAssociationRows(buildResumeJobMatches(file,''))`);
  assert.ok(!html.includes('<img'));
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /\bchecked(?:\s|>)/);
});
