/*
 * Cover letter templates, placeholder resolution, draft preview, and undo.
 * The composer edits the job form; submitJob() persists the draft with the job.
 */

'use strict';

const COVER_LETTER_STARTERS = {
  technical: { name: 'Technical / evidence-led', body: 'Dear Hiring Team,\n\nI am applying for the {{role}} position at {{company}}. [Explain which product, engineering challenge, or team goal interests you and why.]\n\nIn [project or role], I built [system or feature] using [relevant tools]. I chose [approach] because [constraint or trade-off], and validated it through [tests, measurements, or user feedback]. The result was [an outcome you can substantiate].\n\nYour need for [requirement from this listing] connects directly to my experience with [specific evidence]. I would bring [relevant strength] and a thoughtful approach to reliability, collaboration, and delivery.\n\nI would welcome a conversation about how I could contribute to {{company}}. Thank you for your time and consideration.\n\nBest regards,\n{{name}}' },
  concise: { name: 'Concise / role-focused', body: 'Dear Hiring Team,\n\nI am interested in the {{role}} position at {{company}} because [specific reason tied to this role].\n\nMy experience with [relevant skill] includes [a concrete example and a verifiable result]. This aligns with your need for [requirement from the job description].\n\nI would welcome the chance to discuss how I can contribute. Thank you for considering my application.\n\nBest regards,\n{{name}}' }
};

/* Replace only supported placeholders with known values; leave missing and custom tokens visible for editing. */
function resolveCoverLetterFields(body, fields) {
  return String(body || '').replace(/\{\{\s*(company|role|name|linkedin|github|portfolio)\s*\}\}/gi, (token, key) => {
    const value = String(fields[key.toLowerCase()] || '').trim();
    return value || token;
  });
}

function buildCoverLetterOptions() {
  return '<option value="">Choose a template</option><optgroup label="Starter structures">' +
    Object.entries(COVER_LETTER_STARTERS).map(([key, template]) => '<option value="starter:' + key + '">' + escHtml(template.name) + '</option>').join('') +
    '</optgroup>' + ((state.templates || []).length ? '<optgroup label="Your saved templates">' + state.templates.map((template, index) => '<option value="saved:' + index + '">' + escHtml(template.name) + '</option>').join('') + '</optgroup>' : '');
}

/* Keep template preview and undo state local to the composer; applying a template is separate from saving the job. */
function wireCoverLetterComposer() {
  const get = id => document.getElementById(id);
  const section = get('job-cover-letter-section');
  const editor = get('job-cover-letter');
  const select = get('tpl-load-select');
  const apply = get('tpl-load-btn');
  const preview = get('letter-paper-preview');
  const undo = get('letter-undo');
  const status = get('letter-status');
  let previousDraft = null;
  let lastApplied = null;
  const templateText = () => {
    const [kind, key] = select.value.split(':');
    const template = kind === 'starter' ? COVER_LETTER_STARTERS[key] : kind === 'saved' ? (state.templates || [])[Number(key)] : null;
    return template ? resolveCoverLetterFields(template.body, {
      company: get('job-company').value, role: get('job-role').value, name: state.profile?.name,
      linkedin: state.profile?.links?.linkedin, github: state.profile?.links?.github, portfolio: state.profile?.links?.portfolio
    }) : '';
  };
  const refreshTemplate = () => {
    const text = templateText();
    get('letter-template-preview').textContent = text || 'Choose a starter or saved template to preview it here.';
    apply.disabled = !text.trim();
  };
  const refreshDraft = () => {
    const text = editor.value.trim();
    const words = text ? text.split(/\s+/).length : 0;
    get('letter-word-count').textContent = words + (words === 1 ? ' word' : ' words');
    preview.textContent = editor.value || 'Your letter preview will appear here.';
    undo.hidden = previousDraft === null || editor.value !== lastApplied;
  };
  const setView = isPreview => {
    editor.hidden = isPreview;
    preview.hidden = !isPreview;
    get('letter-edit-view').setAttribute('aria-pressed', String(!isPreview));
    get('letter-preview-view').setAttribute('aria-pressed', String(isPreview));
    refreshDraft();
  };
  const refreshOptions = () => {
    const selected = select.value;
    select.innerHTML = buildCoverLetterOptions();
    if ([...select.options].some(option => option.value === selected)) select.value = selected;
    refreshTemplate();
  };
  section.addEventListener('toggle', () => { if (section.open) { refreshOptions(); refreshDraft(); } });
  select.addEventListener('change', refreshTemplate);
  ['job-role', 'job-company'].forEach(id => get(id).addEventListener('input', refreshTemplate));
  editor.addEventListener('input', () => { previousDraft = null; lastApplied = null; status.textContent = ''; refreshDraft(); });
  get('letter-edit-view').onclick = () => setView(false);
  get('letter-preview-view').onclick = () => setView(true);
  apply.onclick = () => {
    const text = templateText();
    if (!text.trim()) return;
    previousDraft = editor.value;
    if (get('letter-insert-mode').value === 'replace') editor.value = text;
    else {
      const position = editor.selectionStart;
      const prefix = position && !/\s$/.test(editor.value.slice(0, position)) ? '\n\n' : '';
      const suffix = position < editor.value.length && !/^\s/.test(editor.value.slice(position)) ? '\n\n' : '';
      editor.setRangeText(prefix + text + suffix, position, position, 'end');
    }
    lastApplied = editor.value;
    setView(false);
    status.textContent = 'Template applied. ' + (/\{\{[^}]+\}\}|\[[^\]]+\]/.test(text) ? 'Complete the marked fields and review your evidence before saving.' : 'Review the draft before saving this job.');
    editor.focus();
  };
  undo.onclick = () => {
    if (previousDraft === null || editor.value !== lastApplied) return;
    editor.value = previousDraft;
    previousDraft = null; lastApplied = null;
    setView(false); status.textContent = 'Previous draft restored.'; editor.focus();
  };
  // Called each time a job is opened so undo cannot restore another job’s draft.
  section.resetComposer = () => {
    previousDraft = null; lastApplied = null; select.value = ''; status.textContent = '';
    get('letter-insert-mode').value = 'insert'; refreshOptions(); setView(false);
  };
  section.resetComposer();
}
