const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
function setup() {
  const context = vm.createContext({localStorage:{getItem:()=>null}, uid:()=> 'id'});
  for (const file of ['core/state.js', 'features/application-writing.js']) vm.runInContext(fs.readFileSync(path.join(root, 'javascript', file), 'utf8'), context);
  return context;
}
test('writing detection distinguishes letters, questions, both and explicit negatives', () => {
  const c = setup();
  assert.equal(c.detectApplicationWriting('Please submit a cover letter.').type, 'letter');
  assert.equal(c.detectApplicationWriting('Cover letter optional.').type, 'letter');
  const result = c.detectApplicationWriting('No cover letter required.\nApplication questions:\n1. Why do you want this role?\n2. Describe a project you delivered (200 words).');
  assert.equal(result.type, 'questions'); assert.equal(result.noLetter, true); assert.equal(result.questions.length, 2);
  assert.equal(c.detectApplicationWriting('Please attach a cover letter.\nWhy are you interested in this company?').type, 'both');
  assert.equal(c.detectApplicationWriting('No cover letter required. No written response required.').type, 'none');
  assert.equal(c.detectApplicationWriting('Please submit a cover letter.\nDo not submit a cover letter.').type, 'unknown');
  assert.equal(c.detectApplicationWriting('Build software. Benefits include healthcare. Any questions?').type, 'unknown');
  assert.equal(c.detectApplicationWriting('No cover letter required.').type, 'unknown');
});
test('question extraction deduplicates prompts and preserves employer limits', () => {
  const c = setup();
  const r = c.detectApplicationWriting('Answer the following questions:\nWhy do you want this role? (150 words)\nWhy do you want this role? (150 words)');
  assert.equal(r.questions.length, 1); assert.match(r.questions[0], /150 words/);
});
test('backup normalization keeps answers and instructions separate from the cover letter', () => {
  const c = setup();
  const value = vm.runInContext(`_normalizeJob({coverLetter:'Dear team',applicationWritingType:'both',applicationInstructions:'Answer these questions',applicationQuestions:[null,{prompt:'Why us?',answer:'My answer'},42]})`, c);
  assert.equal(value.coverLetter, 'Dear team'); assert.equal(value.applicationWritingType, 'both');
  assert.equal(value.applicationQuestions.length, 1); assert.equal(value.applicationQuestions[0].answer, 'My answer');
  assert.equal(c._normalizeJob({}).applicationWritingType, 'unknown');
});

function moveSetup({ text = 'Why this role?\n\nMy answer with original spacing.\n', destination = 'answer', accepted = true, type = 'letter' } = {}) {
  const c = setup();
  const nodes = {
    'job-cover-letter': { value: text, dispatchEvent() { this.refreshed = true; } },
    'letter-status': { textContent: '' },
    'letter-move-destination': { value: destination },
    'job-writing-type': { value: type },
    'job-writing-section': { open: false }
  };
  const entries = [{ prompt: 'Existing question', answer: 'Existing answer' }];
  c.document = { getElementById: id => nodes[id] };
  c.confirm = () => accepted;
  c.Event = class {};
  c.addApplicationQuestion = question => {
    entries.push(question);
    return { querySelector: () => ({ focus() {} }) };
  };
  return { c, nodes, entries, text };
}

test('moving a saved cover-letter draft appends the whole answer without overwriting existing questions', () => {
  const { c, nodes, entries, text } = moveSetup();
  assert.equal(c.moveCoverLetterToQuestions(), true);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0], { prompt: 'Existing question', answer: 'Existing answer' });
  assert.equal(entries[1].answer, text);
  assert.equal(entries[1].prompt, '');
  assert.equal(nodes['job-cover-letter'].value, '');
  assert.equal(nodes['job-cover-letter'].refreshed, true);
  assert.equal(nodes['job-writing-type'].value, 'questions');
  assert.equal(nodes['job-writing-section'].open, true);
  assert.match(nodes['letter-status'].textContent, /Save Job/);
  assert.equal(c.moveCoverLetterToQuestions(), false);
  assert.equal(entries.length, 2);
});

test('moving question text preserves both requirements and declining confirmation keeps the source intact', () => {
  const moved = moveSetup({ destination: 'prompt', type: 'both' });
  assert.equal(moved.c.moveCoverLetterToQuestions(), true);
  assert.equal(moved.entries[1].prompt, moved.text);
  assert.equal(moved.entries[1].answer, '');
  assert.equal(moved.nodes['job-writing-type'].value, 'both');
  const cancelled = moveSetup({ accepted: false });
  assert.equal(cancelled.c.moveCoverLetterToQuestions(), false);
  assert.equal(cancelled.nodes['job-cover-letter'].value, cancelled.text);
  assert.equal(cancelled.entries.length, 1);
  assert.equal(cancelled.nodes['job-writing-type'].value, 'letter');
});
