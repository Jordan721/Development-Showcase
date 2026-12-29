const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  let sequence = 0;
  const messages = [];
  const context = vm.createContext({
    uid: () => 'file-' + ++sequence,
    escHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
    toast: message => messages.push(message), save() {},
    FileReader: class {
      readAsDataURL(file) { this.onload({ target: { result: 'data:text/plain;base64,' + Buffer.from(file.name).toString('base64') } }); }
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript/views/resume.js'), 'utf8'), context);
  return { context, messages };
}

test('shared vault cards retain resume-only review and escape uploaded names', () => {
  const { context } = setup();
  const file = { id: 'sample', name: '<Resume>.txt', fileType: 'txt', size: 1024, uploadedAt: '2026-01-01' };
  const resume = context.vaultFileMarkup(file, 'vault', true);
  const letter = context.vaultFileMarkup(file, 'cover-vault');
  assert.match(resume, /vault-review-btn/);
  assert.doesNotMatch(letter, /review-btn/);
  for (const action of ['view', 'dl', 'rename', 'delete']) assert.match(letter, new RegExp('cover-vault-' + action + '-btn'));
  assert.match(resume, /&lt;Resume>.txt/);
  assert.doesNotMatch(resume, /<Resume>/);
});

test('revisiting a vault does not accumulate drop handlers or duplicate multi-file uploads', () => {
  const { context } = setup();
  const input = { value: '', files: [] };
  const drop = { classList: { add() {}, remove() {} } };
  let files = [];
  let renders = 0;
  for (let visit = 0; visit < 4; visit++) context.wireVaultUploads(input, drop, () => files, () => renders++, 'Resume Vault');
  drop.ondrop({ preventDefault() {}, dataTransfer: { files: [{ name: 'one.txt', size: 10 }, { name: 'two.pdf', size: 20 }] } });
  assert.equal(files.length, 2);
  assert.equal(renders, 2);
  assert.equal(new Set(files.map(file => file.id)).size, 2);
  files = [];
  input.files = [{ name: 'new.docx', size: 30 }]; input.onchange();
  assert.equal(files.length, 1);
  assert.equal(files[0].name, 'new.docx');
  assert.equal(input.value, '');
});

test('unsupported uploads stay out of either vault', () => {
  const { context, messages } = setup();
  const files = [];
  const input = { files: [{ name: 'program.exe', size: 30 }], value: 'selected' };
  context.wireVaultUploads(input, null, () => files, () => {}, 'Cover Letter Vault');
  input.onchange();
  assert.equal(files.length, 0);
  assert.match(messages[0], /unsupported type/);
});

test('a failed upload removes only the unsaved file and keeps existing vault entries', () => {
  const { context, messages } = setup();
  const existing = {id:'existing',name:'Existing.txt'};
  const files = [existing];
  const input = {files:[{name:'new.pdf',size:30}],value:'selected'};
  context.save = () => {throw new Error('Storage full');};
  context.wireVaultUploads(input, null, () => files, () => {}, 'Resume Vault');
  assert.doesNotThrow(() => input.onchange());
  assert.deepEqual(files, [existing]);
  assert.match(messages[0], /Could not save/);
});
