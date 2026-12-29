/* Recover only existing bytes; content matching proposes associations for review. */
'use strict';

function recoverableApplicationResumes(jobs = state.jobs, resumes = state.resumes) {
  const groups = new Map();
  for (const job of jobs) {
    const copy = createApplicationResumeSnapshot(job.resumeSnapshot);
    if (!copy) continue;
    if (!groups.has(copy.dataUrl)) groups.set(copy.dataUrl, { file: copy, jobs: [] });
    groups.get(copy.dataUrl).jobs.push(job);
  }
  return [...groups.values()].filter(group => {
    const existing = resumes.find(file => file.dataUrl === group.file.dataUrl);
    return !existing || group.jobs.some(job => !resumes.some(file => file.id === job.resumeVaultId));
  });
}

function isResumeAssociationApplication(job) {
  const submittedStages = ['applied', 'screening', 'interview', 'offer', 'declined', 'ghosted'];
  return Boolean(job.dateApplied) || submittedStages.includes(job.stage) ||
    (job.stageHistory || []).some(entry => entry && !entry.observed && submittedStages.includes(entry.stage));
}

function buildResumeJobMatches(file, text, jobs = state.jobs, resumes = state.resumes) {
  const words = String(text || '');
  return jobs.filter(isResumeAssociationApplication).map(job => {
    const copy = job.resumeSnapshot;
    const exact = Boolean(copy?.dataUrl && copy.dataUrl === file.dataUrl);
    const linked = resumes.find(resume => resume.id === job.resumeVaultId);
    const linkedSame = Boolean(linked && linked.dataUrl === file.dataUrl);
    const conflict = Boolean(copy?.dataUrl && !exact) || Boolean(linked && !linkedSame);
    const already = exact && job.resumeVaultId === file.id;
    const filename = Boolean(job.resumeFileName && job.resumeFileName.trim().toLowerCase() === String(file.name || '').trim().toLowerCase());
    const skills = [...new Set([...(job.matched || []), ...(job.missing || [])].filter(skill => typeof skill === 'string' && skill.trim()))];
    const hits = words.trim() ? skills.filter(skill => _skillRegex(skill).test(words)) : [];
    const roleWords = [...new Set((job.role || '').toLowerCase().match(/[a-z]{3,}/g) || [])]
      .filter(word => !['the', 'and', 'for', 'with', 'senior', 'junior', 'level', 'remote', 'hybrid'].includes(word));
    const roleHits = roleWords.filter(word => new RegExp('\\b' + word + '\\b', 'i').test(words));
    const evidence = exact ? 'Exact saved application copy' : linkedSame ? 'Existing vault link — confirm the submitted version' :
      filename ? 'Filename matches only — verify the version' : 'Content suggestion — confirm which version you used';
    const rank = (exact ? 10000 : linkedSame ? 5000 : filename ? 1000 : 0) + hits.length * 10 + roleHits.length;
    return { job, exact, conflict, already, eligible: !conflict && !already, evidence, hits, total: skills.length, roleHits, rank };
  }).sort((a, b) => b.rank - a.rank || String(a.job.company).localeCompare(String(b.job.company)));
}

function commitResumeAssociationChanges(mutate) {
  const previousResumes = state.resumes.slice();
  const fields = ['resumeVaultId', 'resumeFileName', 'resumeSnapshot', 'resumeAssociation'];
  const previousFields = state.jobs.map(job => ({ job, values: fields.map(key => [key, Object.hasOwn(job, key), job[key]]) }));
  const previousGoals = JSON.parse(JSON.stringify(state.goals));
  let result;
  try {
    result = mutate();
    save();
    return { ...result, warning: '' };
  } catch (error) {
    // A later profile/goals write can fail after the jobs and vault committed.
    // Report that partial success rather than invite a duplicate recovery.
    let persisted = false;
    try {
      persisted = result && JSON.stringify(readStoredJobs()) === JSON.stringify(state.jobs) &&
        JSON.stringify(readStoredResumes()) === JSON.stringify(state.resumes);
    } catch { /* Storage may be unavailable. */ }
    if (persisted) return { ...result, warning: ' Resume changes saved, but other workspace data could not be saved. Export a JSON backup.' };
    state.resumes = previousResumes;
    state.goals = previousGoals;
    previousFields.forEach(({ job, values }) => values.forEach(([key, existed, value]) => {
      if (existed) job[key] = value;
      else delete job[key];
    }));
    throw error;
  }
}

function recoverApplicationResume(dataUrl) {
  const group = recoverableApplicationResumes().find(item => item.file.dataUrl === dataUrl);
  if (!group) throw new Error('No recoverable copy remains. Refresh the recovery list.');
  return commitResumeAssociationChanges(() => {
    let file = state.resumes.find(item => item.dataUrl === dataUrl);
    const restored = !file;
    if (!file) {
      const { capturedAt, ...copy } = group.file;
      file = { ...copy, id: uid(), uploadedAt: new Date().toISOString(), recoveredAt: new Date().toISOString() };
      state.resumes.unshift(file);
    }
    let relinked = 0;
    for (const job of group.jobs) {
      // A valid link to another version may be intentional. Preserve it.
      if (state.resumes.some(item => item.id === job.resumeVaultId)) continue;
      job.resumeVaultId = file.id;
      job.resumeFileName = file.name;
      relinked++;
    }
    return { restored, relinked };
  });
}

function attachReviewedResume(resumeId, jobIds, expectedDataUrl) {
  const file = state.resumes.find(item => item.id === resumeId);
  if (!file || !createApplicationResumeSnapshot(file)) throw new Error('This resume is no longer available. Review the file again.');
  if (expectedDataUrl && file.dataUrl !== expectedDataUrl) throw new Error('The resume changed after review. Read it again before attaching it.');
  const selected = new Set(jobIds);
  const matches = buildResumeJobMatches(file, '').filter(row => selected.has(row.job.id) && row.eligible);
  if (matches.length !== selected.size || !matches.length) throw new Error('An application changed or already has another resume. Review your selections again.');
  return commitResumeAssociationChanges(() => {
    for (const { job, exact } of matches) {
      job.resumeVaultId = file.id;
      job.resumeFileName = file.name;
      if (!job.resumeSnapshot?.dataUrl) {
        job.resumeSnapshot = createApplicationResumeSnapshot(file);
        job.resumeAssociation = { source: 'user-confirmed', confirmedAt: new Date().toISOString() };
      } else if (!exact) throw new Error('An existing application copy must be preserved.');
    }
    return { attached: matches.length };
  });
}

async function readResumeForAssociations(file) {
  const blob = vaultFileBlob(file);
  if (file.fileType === 'pdf') return readFilePDF(blob);
  if (file.fileType === 'docx') return readFileDOCX(blob);
  return blob.text();
}

let resumeAssociationSession = null;

function resumeAssociationRows(matches) {
  return matches.map((row, index) => `<label class="resume-association-row"><input type="checkbox" data-resume-match="${index}" ${row.eligible ? '' : 'disabled'}><span><strong>${escHtml(row.job.role)} · ${escHtml(row.job.company)}</strong><small>${escHtml(row.conflict ? 'Another resume is already recorded — preserved' : row.already ? 'Already attached with a saved copy' : row.evidence)}</small><small>${row.total ? `${row.hits.length}/${row.total} listed skills found in this resume` : 'No stored job skills to compare'}${row.roleHits.length ? ' · Role words: ' + escHtml(row.roleHits.join(', ')) : ''}${!row.rank ? ' · No matching evidence; select only if you know this was the submitted file.' : ''}</small></span></label>`).join('');
}

function renderResumeRecovery(message = '') {
  const root = document.getElementById('resume-recovery-panel');
  if (!root) return;
  resumeAssociationSession = {};
  const groups = recoverableApplicationResumes();
  root.innerHTML = `<p class="resume-recovery-intro">Recover files still held in saved application copies, or read an uploaded resume and review matching jobs. Files deleted from both the vault and all application copies must be uploaded again.</p>
    <p role="status" id="resume-recovery-status">${escHtml(message)}</p>
    <h3>Recover saved copies</h3><div class="resume-recovery-list">${groups.length ? groups.map((group, index) => `<article class="resume-recovery-card"><div><strong>${escHtml(group.file.name)}</strong><p>${escHtml(group.jobs.map(job => `${job.role} at ${job.company}`).join(' · '))}</p><small>Exact saved file. Existing links to other versions stay unchanged.</small></div><button type="button" class="btn-secondary" data-recover-resume="${index}">Recover &amp; restore missing links</button></article>`).join('') : '<p>No missing resumes or links can be recovered from saved application copies.</p>'}</div>
    <h3>Review uploaded resume matches</h3><p>Content similarity suggests suitable roles; it does not establish which resume you submitted. Choose only applications you can confirm. Existing copies and links to other versions are protected.</p>
    <div class="resume-association-controls"><label class="form-label" for="resume-association-file">Resume to read</label><select class="select-input" id="resume-association-file"><option value="">Choose a vault resume</option>${state.resumes.map(file => `<option value="${escHtml(file.id)}">${escHtml(file.name)}</option>`).join('')}</select><button type="button" class="btn-secondary" id="resume-association-scan">Read resume &amp; review jobs</button></div>
    <p role="status" id="resume-association-status"></p><div id="resume-association-results"></div>`;
  root.querySelectorAll('[data-recover-resume]').forEach(button => {
    button.onclick = () => {
      try {
        const result = recoverApplicationResume(groups[Number(button.dataset.recoverResume)].file.dataUrl);
        renderResumeVault();
        document.getElementById('resume-recovery-status').textContent = `${result.restored ? 'Resume restored. ' : 'Existing vault file reused. '}${result.relinked} missing link(s) restored.${result.warning}`;
      } catch (error) { root.querySelector('#resume-recovery-status').textContent = 'Could not complete recovery. ' + error.message; }
    };
  });
  const select = root.querySelector('#resume-association-file');
  const scan = root.querySelector('#resume-association-scan');
  const status = root.querySelector('#resume-association-status');
  const results = root.querySelector('#resume-association-results');
  select.onchange = () => { resumeAssociationSession = {}; scan.disabled = false; results.replaceChildren(); status.textContent = ''; };
  scan.onclick = async () => {
    const file = state.resumes.find(item => item.id === select.value);
    if (!file) { status.textContent = 'Choose a saved resume first. Upload it to the vault if needed.'; return; }
    const request = {};
    resumeAssociationSession = request;
    const bytes = file.dataUrl;
    scan.disabled = true;
    results.replaceChildren();
    status.textContent = 'Reading resume…';
    let text = '', readWarning = '';
    try { text = await readResumeForAssociations(file); }
    catch { readWarning = 'Could not extract text. Only saved-copy, link, and filename evidence is available. '; }
    if (resumeAssociationSession !== request || !root.isConnected) return;
    scan.disabled = false;
    if (state.resumes.find(item => item.id === file.id)?.dataUrl !== bytes) {
      status.textContent = 'The file changed while it was being read. Review it again.'; return;
    }
    if (!text.trim() && !readWarning) readWarning = 'No readable text found; scanned PDFs may need a text-based version. Only saved records and filenames can be compared. ';
    const matches = buildResumeJobMatches(file, text);
    status.textContent = readWarning + `${matches.length} submitted applications to review. All selections start unchecked.`;
    results.innerHTML = matches.length ? `<label class="form-label" for="resume-association-search">Find an application</label><input class="text-input" id="resume-association-search" type="search" placeholder="Search role or company"><div class="resume-association-list">${resumeAssociationRows(matches)}</div><p id="resume-association-count" role="status">0 selected</p><button type="button" class="btn-primary" id="resume-association-apply" disabled>Attach to selected applications</button>` : '<p>No submitted applications found. Saved opportunities are not treated as applications.</p>';
    if (!matches.length) return;
    const apply = results.querySelector('#resume-association-apply');
    const inputs = [...results.querySelectorAll('[data-resume-match]')];
    const selectedIds = () => inputs.filter(input => input.checked && !input.disabled).map(input => matches[Number(input.dataset.resumeMatch)].job.id);
    const updateCount = () => {
      const count = selectedIds().length;
      results.querySelector('#resume-association-count').textContent = `${count} selected, including any hidden by search`;
      apply.disabled = count === 0;
    };
    inputs.forEach(input => input.onchange = updateCount);
    results.querySelector('#resume-association-search').oninput = event => {
      const query = event.target.value.trim().toLowerCase();
      inputs.forEach(input => {
        const job = matches[Number(input.dataset.resumeMatch)].job;
        input.closest('label').hidden = !`${job.role} ${job.company}`.toLowerCase().includes(query);
      });
      updateCount();
    };
    apply.onclick = () => {
      const ids = selectedIds();
      if (!ids.length || !confirm(`Confirm that "${file.name}" is the resume you used for these ${ids.length} application(s). This saves the reviewed associations now; it does not infer submission history.`)) return;
      try {
        const result = attachReviewedResume(file.id, ids, bytes);
        renderResumeVault();
        document.getElementById('resume-recovery-status').textContent = `${result.attached} application(s) linked. Existing application copies were preserved.${result.warning}`;
      } catch (error) { status.textContent = 'Could not attach the resume. ' + error.message; }
    };
  };
}
