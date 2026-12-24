/* Keep employer prompts and answers separate from a cover-letter draft. */
'use strict';

function detectApplicationWriting(text) {
  const lines = String(text || '').replace(/\r/g, '').split(/\n|(?<=[.!?])\s+(?=[A-Z])/).map(line => line.trim()).filter(Boolean);
  const evidence = [];
  const questions = [];
  let letter = false, noLetter = false, questionSignal = false, noWriting = false;
  let inQuestions = false;
  for (const line of lines) {
    const mentionsLetter = /\bcover[ -]letter\b/i.test(line);
    const negativeLetter = /\b(?:no|without)\s+(?:a\s+)?cover[ -]letter\b|cover[ -]letter\s+(?:is\s+|are\s+)?(?:not\s+(?:required|needed|requested)|unnecessary)|(?:do not|don't)\s+(?:submit|send|include|upload)\s+(?:a\s+)?cover[ -]letter/i.test(line);
    if (negativeLetter) { noLetter = true; evidence.push(line); }
    else if (mentionsLetter && /\b(?:submit|send|include|upload|attach|required|optional|encouraged|provide|please|must)\b/i.test(line)) { letter = true; evidence.push(line); }
    if (/\b(?:no written (?:response|application)|no (?:application )?questions)\s+(?:is |are )?(?:required|needed|requested)\b/i.test(line)) { noWriting = true; evidence.push(line); }
    const heading = /^(?:#+\s*)?(?:application|screening|supplemental|supplementary)\s+questions?\s*:?(?:\s|$)/i.test(line);
    const request = /\b(?:answer|respond to|complete)\b.{0,45}\b(?:following|application|screening|these|supplemental)\s+questions?\b/i.test(line);
    if (heading || request) { inQuestions = true; questionSignal = true; evidence.push(line); }
    else if (/^(?:#+\s*)?(?:benefits|responsibilities|qualifications|about us|interview process|faq)\s*:?$/i.test(line)) inQuestions = false;
    const prompt = line.replace(/^(?:[-*•]|\d+[.)])\s*/, '');
    const directPrompt = /^(?:why (?:do you|are you|would you)|what (?:interests you|makes you|experience do you)|describe (?:a|an|your)|tell us (?:about|why)|explain (?:how|why)|how (?:have you|would you|do you))\b/i.test(prompt);
    if ((inQuestions && /\?|^(?:describe|explain|tell us|provide|outline)\b/i.test(prompt)) || directPrompt) {
      questions.push(prompt); questionSignal = true; evidence.push(line);
    }
  }
  const conflict = letter && noLetter;
  const type = conflict ? 'unknown' : letter && questionSignal ? 'both' : letter ? 'letter' : questionSignal ? 'questions' : noLetter && noWriting ? 'none' : 'unknown';
  return { type, questions: [...new Set(questions)], evidence: [...new Set(evidence)], noLetter, conflict };
}

function addApplicationQuestion(question = {}) {
  const root = document.getElementById('job-application-questions');
  const card = document.createElement('fieldset');
  card.className = 'prep-round';
  const legend = document.createElement('legend'); legend.textContent = 'Application question'; card.append(legend);
  for (const [key, label, rows] of [['prompt', 'Employer question / prompt', 3], ['answer', 'Your answer', 5]]) {
    const wrapper = document.createElement('label'); wrapper.className = 'form-label'; wrapper.textContent = label;
    const input = document.createElement('textarea'); input.className = 'text-area'; input.rows = rows;
    input.dataset.questionField = key; input.value = typeof question[key] === 'string' ? question[key] : '';
    wrapper.append(input); card.append(wrapper);
    if (key === 'answer') {
      const count = document.createElement('p'); count.className = 'label-hint';
      const update = () => { const text = input.value.trim(); count.textContent = `${text ? text.split(/\s+/).length : 0} words · ${input.value.length} characters`; };
      input.addEventListener('input', update); update(); card.append(count);
    }
  }
  const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'btn-ghost'; remove.textContent = 'Remove question';
  remove.onclick = () => { if (!card.querySelector('[data-question-field="answer"]').value.trim() || confirm('Remove this question and its draft answer?')) card.remove(); };
  card.append(remove); root.append(card);
  return card;
}

function moveCoverLetterToQuestions() {
  const editor = document.getElementById('job-cover-letter');
  const status = document.getElementById('letter-status');
  const text = editor.value;
  if (!text.trim()) {
    status.textContent = 'There is no cover-letter text to move.';
    return false;
  }
  const destination = document.getElementById('letter-move-destination').value === 'prompt' ? 'prompt' : 'answer';
  if (!confirm('Move the entire cover-letter field into a new application ' + (destination === 'prompt' ? 'question' : 'answer draft') + '? The cover-letter field will be cleared. Existing questions and answers will stay in place. Choose Save Job to keep the move.')) return false;
  // Append successfully before clearing the source, retaining all wording and spacing.
  const card = addApplicationQuestion({ prompt: destination === 'prompt' ? text : '', answer: destination === 'answer' ? text : '' });
  editor.value = '';
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  const type = document.getElementById('job-writing-type');
  if (type.value !== 'both') type.value = 'questions';
  document.getElementById('job-writing-section').open = true;
  status.textContent = 'Text moved to application questions. Review the new entry and choose Save Job to keep the move.';
  card.querySelector(`[data-question-field="${destination}"]`).focus();
  return true;
}

function readApplicationWriting() {
  return {
    applicationWritingType: document.getElementById('job-writing-type').value,
    applicationInstructions: document.getElementById('job-writing-instructions').value.trim(),
    applicationQuestions: [...document.querySelectorAll('#job-application-questions fieldset')].map(card => ({
      prompt: card.querySelector('[data-question-field="prompt"]').value.trim(),
      answer: card.querySelector('[data-question-field="answer"]').value.trim()
    })).filter(question => question.prompt || question.answer)
  };
}

function reviewApplicationWriting(fallback) {
  const instructions = document.getElementById('job-writing-instructions');
  if (!instructions) return;
  const source = instructions.value.trim() || fallback || document.getElementById('job-description').value;
  const result = detectApplicationWriting(source);
  const names = { unknown: 'Unclear — choose manually', letter: 'Cover letter', questions: 'Application questions', both: 'Cover letter and application questions', none: 'No written response requested' };
  document.getElementById('writing-detection').textContent = `Suggestion: ${names[result.type]}. ${result.noLetter ? 'Wording says a cover letter is not requested. ' : ''}${result.conflict ? 'Conflicting cover-letter instructions. ' : ''}${result.evidence.length ? 'Matched wording: ' + result.evidence.join(' / ') : 'No clear application-writing instructions found.'} Review the original application.`;
  const draft = document.getElementById('job-cover-letter').value.trim();
  if (draft) {
    const draftQuestions = detectApplicationWriting(draft).questions.length;
    const looksLikeLetter = /^(?:dear\s|to (?:the )?hiring|hello (?:hiring|recruiting))/i.test(draft) || /\b(?:sincerely|best regards|dear hiring team)\b/i.test(draft);
    document.getElementById('writing-detection').textContent += ` Existing cover-letter field: ${looksLikeLetter && draftQuestions ? 'contains letter wording and question prompts' : looksLikeLetter ? 'looks like a cover letter' : draftQuestions ? 'contains application-style question prompts' : 'unclear format; review manually'}. The draft does not establish what the employer requested.`;
  }
  const apply = document.getElementById('writing-apply'); apply.hidden = result.type === 'unknown';
  apply.onclick = () => {
    const latest = instructions.value.trim() || fallback || document.getElementById('job-description').value;
    if (latest !== source) { reviewApplicationWriting(fallback); return; }
    document.getElementById('job-writing-type').value = result.type;
    const current = readApplicationWriting().applicationQuestions.map(question => question.prompt.toLowerCase());
    for (const prompt of result.questions) if (!current.includes(prompt.toLowerCase())) { addApplicationQuestion({ prompt }); current.push(prompt.toLowerCase()); }
    if (['letter', 'both'].includes(result.type)) document.getElementById('job-cover-letter-section').open = true;
    apply.hidden = true;
    document.getElementById('writing-detection').textContent += ' Suggestion applied. Existing answers and cover-letter drafts are preserved. Choose Save Job to keep changes.';
  };
  document.getElementById('job-writing-section').open = true;
}

function resetApplicationWriting(job) {
  document.getElementById('job-writing-type').value = job?.applicationWritingType || 'unknown';
  document.getElementById('job-writing-instructions').value = job?.applicationInstructions || '';
  document.getElementById('job-application-questions').replaceChildren();
  (Array.isArray(job?.applicationQuestions) ? job.applicationQuestions : []).forEach(addApplicationQuestion);
  document.getElementById('writing-detection').textContent = '';
  document.getElementById('writing-apply').hidden = true;
  document.getElementById('job-writing-section').open = Boolean(job?.applicationInstructions || job?.applicationQuestions?.length || job?.applicationWritingType && job.applicationWritingType !== 'unknown');
  document.getElementById('writing-detect').onclick = () => reviewApplicationWriting();
  document.getElementById('writing-add-question').onclick = () => addApplicationQuestion();
  document.getElementById('letter-move-destination').value = 'answer';
  document.getElementById('letter-move-to-questions').onclick = moveCoverLetterToQuestions;
}
