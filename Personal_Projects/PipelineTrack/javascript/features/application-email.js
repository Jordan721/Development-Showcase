/*
 * Reviewed email updates: classify a message, preview its effect, then record it.
 * Stage changes pass through a plan so conflicts and duplicate messages can be checked.
 */

'use strict';

const APPLICATION_EMAIL_TYPES = {
  confirmation: { label: 'Application received', stage: 'applied' },
  screening: { label: 'Screening invitation', stage: 'screening' },
  interview: { label: 'Interview invitation', stage: 'interview' },
  offer: { label: 'Offer received', stage: 'offer' },
  accepted: { label: 'Offer accepted', stage: 'offer', decision: 'accepted' },
  rejected: { label: 'Not selected by employer', stage: 'declined' },
  withdrawn: { label: 'Declined / withdrawn by you', stage: 'withdrew', decision: 'declined' }
};

function normalizeApplicationEmail(text) {
  return String(text || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function classifyApplicationEmail(text) {
  const rules = [
    ['accepted', /(?:you(?: have|'ve) accepted (?:our |the )?(?:job |employment )?offer|(?:i|we) (?:am |are )?(?:pleased to |happy to )?accept (?:your |the )?(?:job |employment )?offer|offer acceptance (?:is |has been )?confirmed)/i],
    ['withdrawn', /(?:i (?:must |have decided to |would like to )?(?:decline (?:your |the )?(?:job |employment )?offer|withdraw my application)|you(?: have|'ve) (?:declined (?:our |the )?offer|withdrawn your application))/i],
    ['rejected', /(?:not (?:be )?(?:moving|proceeding) forward with your (?:application|candidacy)|(?:unable|not able) to offer you (?:the |a )?(?:position|role|employment)|your application (?:was|has been) (?:unsuccessful|rejected)|(?:we(?: have|'ve)?|the team has) (?:decided |chosen )?(?:to )?(?:pursue|move forward with|select) (?:other|another) candidat|unfortunately[^.!?]{0,100}(?:not selected|not been selected|will not be moving forward))/i],
    ['offer', /(?:pleased to offer you|(?:extend|extending) (?:you )?(?:a |an |the )?(?:job |employment )?offer|offer of employment|we would like to offer you (?:the |a )?(?:role|position))/i],
    ['interview', /(?:(?:invite|inviting) you to (?:an? |the |our )?(?:technical |onsite |on-site |virtual |video |final )?interview|(?:schedule|scheduling|arrange) (?:an? |your |the )?(?:technical |onsite |on-site |virtual |video |final )?interview|interview (?:has been |is )?(?:confirmed|scheduled))/i],
    ['screening', /(?:(?:schedule|arrange|invite you to) (?:a |an )?(?:phone screen|screening call|recruiter call)|phone screen (?:is |has been )?(?:scheduled|confirmed))/i],
    ['confirmation', /(?:received your application|your application has been (?:received|submitted)|thank you for applying|application (?:receipt |submission )?confirmation)/i]
  ];
  const hits = rules.map(([kind, rule]) => ({ kind, match: String(text || '').match(rule) })).filter(hit => hit.match);
  const relevant = hits.filter(hit => !(hit.kind === 'offer' && hits.some(other => other.kind === 'accepted')));
  if (relevant.length !== 1) return { kind: '', evidence: relevant.length ? 'Mixed signals found. Choose the message type after reviewing the full email.' : 'No clear outcome found. Review the email and choose its message type.' };
  const hit = relevant[0];
  const context = String(text || '').slice(Math.max(0, hit.match.index - 90), hit.match.index + hit.match[0].length + 90);
  if (['interview', 'screening', 'offer'].includes(hit.kind) && /\b(?:may|might|could)\b|\bif\s+(?:you|we|the|a)\b|\bnot\s+(?:be\s+)?(?:scheduling|inviting|offering|schedule|invite|offer)/i.test(context)) {
    return { kind: '', evidence: 'The wording may be conditional or negative. Confirm the outcome manually.' };
  }
  return { kind: relevant[0].kind, evidence: 'Matched wording: “' + relevant[0].match[0] + '”. Confirm this refers to the selected role.' };
}

/* Compute a proposed update without mutating the job; the UI can request acknowledgement for conflicting outcomes. */
function planApplicationEmail(job, text, kind) {
  const type = APPLICATION_EMAIL_TYPES[kind];
  if (!job || !normalizeApplicationEmail(text) || !type) return { valid: false, message: 'Select a job, paste an email, and confirm a message type.' };
  if ((Array.isArray(job.applicationEmails) ? job.applicationEmails : []).some(entry => entry && normalizeApplicationEmail(entry.body) === normalizeApplicationEmail(text))) {
    return { valid: false, duplicate: true, message: 'This email is already recorded for this job. No duplicate update will be added.' };
  }
  const rank = { saved: 0, applied: 1, screening: 2, interview: 3, offer: 4 };
  const closed = ['declined', 'withdrew', 'ghosted', 'archived'].includes(job.stage);
  // A receipt confirms submission; it never undoes a later stage or recorded outcome.
  const stage = kind === 'confirmation' && job.stage !== 'saved' ? job.stage : type.stage;
  const decision = type.decision || (stage === 'offer' ? job.offerDecision : undefined);
  const requiresOverride = stage !== job.stage && (closed || job.stage === 'offer' || (rank[job.stage] != null && rank[stage] != null && rank[stage] < rank[job.stage])) || !!(job.offerDecision === 'accepted' && (decision === 'declined' || stage !== 'offer'));
  const label = value => STAGE_LABELS[value] || value;
  const unchanged = stage === job.stage && decision === job.offerDecision;
  return { valid: true, stage, decision, requiresOverride, message: (requiresOverride ? 'This conflicts with an existing stage or outcome. ' : '') + (unchanged ? 'Already at ' + label(stage) + '. Record the email without adding another stage change.' : 'Reviewed change: ' + label(job.stage) + ' → ' + label(stage) + (decision === 'accepted' ? ' · offer accepted' : '')) + (kind === 'confirmation' && job.stage !== 'saved' && job.stage !== 'applied' ? ' Your later outcome will be preserved.' : '') };
}

/* Keep the email and stage change together in memory; restore the original job if persistence fails. */
function recordApplicationEmail(job, text, kind, override, persist, at = new Date().toISOString()) {
  const plan = planApplicationEmail(job, text, kind);
  if (!plan.valid || plan.requiresOverride && !override) return { saved: false, ...plan };
  const previous = JSON.parse(JSON.stringify(job));
  job.applicationEmails = [...(Array.isArray(job.applicationEmails) ? job.applicationEmails : []), { id: uid(), body: text.trim(), kind, at, fromStage: job.stage, stage: plan.stage }];
  job.stage = plan.stage;
  if (plan.decision) job.offerDecision = plan.decision;
  else delete job.offerDecision;
  try { persist(); }
  catch (error) { Object.keys(job).forEach(key => delete job[key]); Object.assign(job, previous); throw error; }
  return { saved: true, ...plan };
}

function renderApplicationEmailSummary(job) {
  const target = document.getElementById('detail-email-summary');
  if (!target) return;
  const emails = (Array.isArray(job.applicationEmails) ? job.applicationEmails : []).filter(entry => entry && typeof entry.body === 'string');
  const summary = [job.offerDecision === 'accepted' ? 'Offer accepted' : '', emails.length ? emails.length + ' reviewed email' + (emails.length === 1 ? '' : 's') + ' recorded' : ''].filter(Boolean).join(' · ');
  target.innerHTML = escHtml(summary) + (emails.length ? '<details class="email-history"><summary>Reviewed email history</summary>' + [...emails].reverse().map(entry => '<article><strong>' + escHtml(APPLICATION_EMAIL_TYPES[entry.kind]?.label || 'Reviewed email') + '</strong><pre>' + escHtml(entry.body) + '</pre></article>').join('') + '</details>' : '');
  target.hidden = !summary;
}

function wireApplicationEmailReview() {
  const get = id => document.getElementById(id);
  const dialog = get('email-review-dialog');
  const jobs = get('email-review-job');
  const text = get('email-review-text');
  const kind = get('email-review-kind');
  const override = get('email-review-override');
  const apply = get('email-review-apply');
  let returnFocus;
  const selectedJob = () => state.jobs.find(job => job.id === jobs.value);
  const refresh = () => {
    const plan = planApplicationEmail(selectedJob(), text.value, kind.value);
    get('email-review-plan').textContent = plan.message;
    get('email-review-override-row').hidden = !plan.requiresOverride;
    apply.disabled = !plan.valid || plan.requiresOverride && !override.checked;
    apply.textContent = plan.valid && plan.stage === selectedJob()?.stage ? 'Record reviewed email' : 'Apply reviewed update';
  };
  const invalidate = () => { get('email-review-result').hidden = true; apply.disabled = true; override.checked = false; get('email-review-status').textContent = ''; };
  function open(id = '') {
    returnFocus = document.activeElement;
    jobs.innerHTML = '<option value="">Choose an opportunity</option>' + state.jobs.map(job => '<option value="' + escHtml(job.id) + '">' + escHtml(job.role + ' · ' + job.company + ' — ' + (STAGE_LABELS[job.stage] || job.stage)) + '</option>').join('');
    jobs.value = id; text.value = ''; kind.value = ''; invalidate();
    dialog.showModal(); (id ? text : jobs).focus();
  }
  get('board-review-email').onclick = () => open();
  get('detail-review-email').onclick = () => open(state.activeJobId);
  get('email-review-close').onclick = () => dialog.close();
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => { if (returnFocus?.isConnected) returnFocus.focus(); });
  text.addEventListener('input', invalidate); jobs.addEventListener('change', invalidate);
  kind.addEventListener('change', () => { override.checked = false; refresh(); });
  override.addEventListener('change', refresh);
  get('email-review-analyze').onclick = () => {
    if (!selectedJob() || !text.value.trim()) { get('email-review-status').textContent = 'Choose a job and paste the email first.'; return; }
    const suggestion = classifyApplicationEmail(text.value);
    kind.value = suggestion.kind; override.checked = false;
    get('email-review-evidence').textContent = suggestion.evidence;
    get('email-review-result').hidden = false; get('email-review-status').textContent = ''; refresh();
  };
  apply.onclick = () => {
    if (get('email-review-result').hidden) return;
    const job = selectedJob();
    const goalsBefore = JSON.parse(JSON.stringify(state.goals));
    let result;
    try { result = recordApplicationEmail(job, text.value, kind.value, override.checked, save); }
    catch { state.goals = goalsBefore; get('email-review-status').textContent = 'Could not save this update. Your draft and previous job state are preserved. Try again.'; return; }
    if (!result.saved) { refresh(); return; }
    dialog.close();
    renderView(state.activeView);
    if (document.getElementById('modal-detail').classList.contains('open')) openJobDetail(job.id);
    toast('Reviewed email recorded. ' + (job.offerDecision === 'accepted' ? 'Offer acceptance saved.' : 'Pipeline updated.'), 'success');
  };
}
