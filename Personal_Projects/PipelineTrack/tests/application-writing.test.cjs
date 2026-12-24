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
