'use strict';

const APPLICATION_ITEMS = [
  ['resume', 'Résumé'], ['coverLetter', 'Cover letter'], ['applicationQuestions', 'Application answers'], ['linkedin', 'LinkedIn'],
  ['github', 'GitHub'], ['portfolio', 'Portfolio'], ['references', 'References'], ['samples', 'Work samples']
];

function applicationItemState(job, key) {
  const item = job.applicationMaterials?.[key];
  return {
    requirement: ['required', 'optional'].includes(item?.requirement) ? item.requirement : '',
    ready: item?.ready === true
  };
}

function applicationMissingItems(job, profile) {
  return APPLICATION_ITEMS.filter(([key]) => {
    const item = applicationItemState(job, key);
    if (item.requirement !== 'required') return false;
    if (['linkedin', 'github', 'portfolio'].includes(key)) return !normalizeProfessionalUrl(profile.links?.[key]).url;
    return !item.ready;
  }).map(([, label]) => label);
}

function renderApplicationHelper(job) {
  const host = document.getElementById('application-helper');
  if (!host) return;
  const missing = applicationMissingItems(job, state.profile);
  const links = PROFESSIONAL_LINK_TYPES.map(type => ({ label: type.name, url: state.profile.links?.[type.key] }))
    .concat(state.profile.customLinks || []).map(link => ({ label: link.label, url: normalizeProfessionalUrl(link.url).url })).filter(link => link.url);
  host.innerHTML = `<h3>Application helper</h3><p>Track what this application asks for. Changes save automatically.</p>
    <div class="application-materials">${APPLICATION_ITEMS.map(([key, label]) => {
      const item = applicationItemState(job, key);
      const isLink = ['linkedin', 'github', 'portfolio'].includes(key);
      const available = isLink && !!normalizeProfessionalUrl(state.profile.links?.[key]).url;
      return `<div class="application-material-row"><label for="application-requirement-${key}">${label}</label>
        <select id="application-requirement-${key}" class="text-input" data-material="${key}"><option value="">Not requested</option><option value="required"${item.requirement === 'required' ? ' selected' : ''}>Required</option><option value="optional"${item.requirement === 'optional' ? ' selected' : ''}>Optional</option></select>
        ${isLink ? `<span>${available ? 'Link saved' : 'Add in My Profile'}</span>` : `<label><input type="checkbox" data-ready="${key}"${item.ready ? ' checked' : ''}> Ready</label>`}</div>`;
    }).join('')}</div>
    <p role="status" class="application-helper-status">${missing.length ? `Still needed: ${escHtml(missing.join(', '))}. Add missing links in My Profile; mark documents ready once prepared.` : 'No missing required items marked. Review the application before submitting.'}</p>
    <h4>Quick-copy profile links</h4><p>Manage these links in My Profile.</p>
    <div class="application-copy-links">${links.map((link, index) => `<label>${escHtml(link.label || 'Custom link')}<span><input class="text-input" readonly value="${escHtml(link.url)}" aria-label="${escHtml(link.label || 'Custom link')} address"><button type="button" class="btn-secondary" data-application-copy="${index}">Copy</button></span></label>`).join('') || '<p>No profile links saved yet.</p>'}</div><p data-copy-status role="status"></p>`;
  host.onchange = event => {
    const key = event.target.dataset.material || event.target.dataset.ready;
    if (!APPLICATION_ITEMS.some(([item]) => item === key)) return;
    const previous = job.applicationMaterials;
    const item = applicationItemState(job, key);
    if (event.target.dataset.material) item.requirement = event.target.value;
    else item.ready = event.target.checked;
    job.applicationMaterials = { ...previous, [key]: item };
    try { save(); }
    catch { job.applicationMaterials = previous; renderApplicationHelper(job); host.querySelector('.application-helper-status').textContent = 'Could not save. Please try again.'; return; }
    const focusId = event.target.id;
    const readyKey = event.target.dataset.ready;
    renderApplicationHelper(job);
    (focusId ? document.getElementById(focusId) : host.querySelector(`[data-ready="${readyKey}"]`))?.focus();
  };
  host.onclick = async event => {
    const button = event.target.closest('[data-application-copy]');
    if (!button) return;
    const input = button.previousElementSibling;
    const status = host.querySelector('[data-copy-status]');
    try { await navigator.clipboard.writeText(input.value); status.textContent = 'Link copied.'; }
    catch { input.focus(); input.select(); status.textContent = 'Copy the selected link manually; clipboard access is unavailable.'; }
  };
}
