const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  let sequence = 0;
  const context = vm.createContext({
    uid: () => 'email-' + ++sequence,
    STAGE_LABELS: { saved: 'Saved', applied: 'Applied', screening: 'Screening', interview: 'Interview', offer: 'Offer', declined: 'Not Selected', withdrew: 'Declined', archived: 'Archived' }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript/features/application-email.js'), 'utf8'), context);
  return context;
}

test('email suggestions recognize receipts, screening, interviews, and offers', () => {
  const app = setup();
  for (const [body, expected] of [
    ['We received your application for Engineer.', 'confirmation'],
    ['Please schedule a phone screen with our recruiter.', 'screening'],
    ['We invite you to a technical interview.', 'interview'],
    ['We are pleased to offer you the position.', 'offer'],
    ['We are delighted you have accepted our offer.', 'accepted']
  ]) assert.equal(app.classifyApplicationEmail(body).kind, expected);
});

test('employer rejection and applicant withdrawal remain distinct', () => {
  const app = setup();
  assert.equal(app.classifyApplicationEmail('We are not moving forward with your application.').kind, 'rejected');
  assert.equal(app.classifyApplicationEmail('I have decided to decline the offer.').kind, 'withdrawn');
  assert.equal(app.classifyApplicationEmail('You have withdrawn your application.').kind, 'withdrawn');
});

test('mixed signals, generic acceptance, and uncertain wording require manual review', () => {
  const app = setup();
  assert.equal(app.classifyApplicationEmail('Thank you for applying. We are not moving forward with your application.').kind, '');
  assert.equal(app.classifyApplicationEmail('Your application was accepted for review.').kind, '');
  assert.equal(app.classifyApplicationEmail('We may schedule an interview if you are selected.').kind, '');
});

test('late confirmation emails preserve later stages and accepted offers', () => {
  const app = setup();
  for (const stage of ['interview', 'offer', 'declined', 'withdrew', 'archived']) {
    const job = { stage, offerDecision: stage === 'offer' ? 'accepted' : undefined };
    const plan = app.planApplicationEmail(job, 'Application received.', 'confirmation');
    assert.equal(plan.stage, stage);
    assert.equal(plan.requiresOverride, false);
    if (stage === 'offer') assert.equal(plan.decision, 'accepted');
  }
});

test('closed outcomes and backward changes require explicit acknowledgement', () => {
  const app = setup();
  for (const job of [{ stage: 'declined' }, { stage: 'offer', offerDecision: 'accepted' }, { stage: 'interview' }]) {
    const before = JSON.stringify(job);
    let saves = 0;
    const result = app.recordApplicationEmail(job, 'Schedule a phone screen.', 'screening', false, () => saves++);
    assert.equal(result.saved, false);
    assert.equal(saves, 0);
    assert.equal(JSON.stringify(job), before);
  }
});

test('repeated emails are deduplicated across reloads and same-stage updates do not change stage', () => {
  const app = setup();
  const job = { stage: 'applied', stageHistory: [{ stage: 'applied', at: '2026-01-01T00:00:00Z' }] };
  let saves = 0;
  const first = app.recordApplicationEmail(job, 'We received your application.', 'confirmation', false, () => saves++);
  assert.equal(first.saved, true);
  assert.equal(job.stage, 'applied');
  assert.equal(job.stageHistory.length, 1);
  const reloaded = JSON.parse(JSON.stringify(job));
  const duplicate = app.recordApplicationEmail(reloaded, '  WE received  your application.\n', 'confirmation', false, () => saves++);
  assert.equal(duplicate.saved, false);
  assert.equal(duplicate.duplicate, true);
  assert.equal(saves, 1);
  assert.equal(reloaded.applicationEmails.length, 1);
});

test('accepted offers record the decision and conflicting updates require override', () => {
  const app = setup();
  const job = { stage: 'offer' };
  assert.equal(app.recordApplicationEmail(job, 'You have accepted our offer.', 'accepted', false, () => {}).saved, true);
  assert.equal(job.offerDecision, 'accepted');
  assert.equal(app.recordApplicationEmail(job, 'Not moving forward with your application.', 'rejected', false, () => {}).saved, false);
  assert.equal(job.stage, 'offer');
  assert.equal(app.recordApplicationEmail(job, 'Not moving forward with your application.', 'rejected', true, () => {}).saved, true);
  assert.equal(job.stage, 'declined');
  assert.equal(job.offerDecision, undefined);
});

test('failed persistence restores stage, outcome, messages, and history for a retry', () => {
  const app = setup();
  const job = { stage: 'applied', stageHistory: [{ stage: 'applied', at: '2026-01-01T00:00:00Z' }] };
  const before = JSON.stringify(job);
  assert.throws(() => app.recordApplicationEmail(job, 'Interview scheduled.', 'interview', false, () => {
    job.stageHistory.push({ stage: 'interview' });
    throw new Error('Storage full');
  }), /Storage full/);
  assert.equal(JSON.stringify(job), before);
  assert.equal(app.recordApplicationEmail(job, 'Interview scheduled.', 'interview', false, () => {}).saved, true);
});
