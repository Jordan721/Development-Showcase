const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('toolkit shows only saved cover letters and escapes their contents', () => {
  const context = vm.createContext({
    window: {}, document: { addEventListener() {} },
    escHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript/features/job-workspace.js'), 'utf8'), context);
  for (const coverLetter of [undefined, null, '', ' \n\t ', {}]) {
    assert.equal(context.jobCoverLetterTool({ coverLetter }), '');
  }
  const rendered = context.jobCoverLetterTool({ coverLetter: 'Dear team,\n\n<script>alert(1)</script>\nAlex' });
  assert.match(rendered, /<details class="job-tool job-tool--cover-letter">/);
  assert.match(rendered, /Cover letter/);
  assert.ok(rendered.includes('Dear team,\n\n&lt;script&gt;alert(1)&lt;/script&gt;\nAlex'));
  assert.ok(!rendered.includes('<script>'));
});

function setup() {
  const nodes = new Map();
  function get(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', textContent: '', hidden: false, disabled: false, selectionStart: 0,
      options: [], attributes: {}, handlers: {},
      addEventListener(type, callback) { this.handlers[type] = callback; },
      setAttribute(key, value) { this.attributes[key] = value; }, focus() {},
      setRangeText(text, start, end) { this.value = this.value.slice(0, start) + text + this.value.slice(end); }
    });
    return nodes.get(id);
  }
  const context = vm.createContext({
    document: { getElementById: get },
    state: { profile: { name: 'Alex' }, templates: [{ name: '<Custom>', body: '{{company}} / {{role}} / {{name}}' }] },
    escHtml: value => String(value).replaceAll('<', '&lt;')
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript/features/cover-letter.js'), 'utf8'), context);
  context.wireCoverLetterComposer();
  return { context, get };
}

test('template fields resolve without modifying user evidence or consuming unknown fields', () => {
  const { context } = setup();
  assert.equal(context.resolveCoverLetterFields('{{Company}}: {{role}} / {{name}} / {{other}} / [result]', {
    company: 'A$&B', role: 'Engineer'
  }), 'A$&B: Engineer / {{name}} / {{other}} / [result]');
  assert.match(context.buildCoverLetterOptions(), /&lt;Custom>/);
});

test('preview preserves a draft; template insertion and replacement can each be undone', () => {
  const { get } = setup();
  const editor = get('job-cover-letter');
  editor.value = 'Existing draft'; editor.selectionStart = editor.value.length;
  get('job-company').value = 'Acme'; get('job-role').value = 'Engineer';
  const select = get('tpl-load-select'); select.value = 'saved:0'; select.handlers.change();
  assert.equal(get('letter-template-preview').textContent, 'Acme / Engineer / Alex');
  assert.equal(editor.value, 'Existing draft');
  get('letter-insert-mode').value = 'insert'; get('tpl-load-btn').onclick();
  assert.equal(editor.value, 'Existing draft\n\nAcme / Engineer / Alex');
  get('letter-undo').onclick(); assert.equal(editor.value, 'Existing draft');
  get('letter-insert-mode').value = 'replace'; get('tpl-load-btn').onclick();
  assert.equal(editor.value, 'Acme / Engineer / Alex');
  get('letter-preview-view').onclick();
  assert.equal(get('letter-paper-preview').textContent, editor.value);
  assert.equal(editor.hidden, true);
  get('letter-undo').onclick(); assert.equal(editor.value, 'Existing draft');
});

test('manual edits and opening another job invalidate stale template undo', () => {
  const { get } = setup();
  get('tpl-load-select').value = 'starter:concise'; get('tpl-load-btn').onclick();
  get('job-cover-letter').value = 'My revised letter';
  get('job-cover-letter').handlers.input();
  get('letter-undo').onclick();
  assert.equal(get('job-cover-letter').value, 'My revised letter');
  get('job-cover-letter-section').resetComposer();
  get('letter-undo').onclick();
  assert.equal(get('job-cover-letter').value, 'My revised letter');
  assert.equal(get('letter-undo').hidden, true);
});
