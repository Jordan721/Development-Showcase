/*
 * Professional link cards with URL validation, copy/open actions, and persistence.
 * Built-in profiles and custom links share validation before becoming clickable links.
 */

'use strict';

const PROFESSIONAL_LINK_TYPES = [
  { key: 'linkedin', name: 'LinkedIn', description: 'Your experience and professional network.', icon: 'in', placeholder: 'linkedin.com/in/yourname' },
  { key: 'github', name: 'GitHub', description: 'Your code, projects, and contributions.', icon: '&lt;/&gt;', placeholder: 'github.com/yourusername' },
  { key: 'portfolio', name: 'Portfolio', description: 'Your work, with the story behind it.', icon: 'W', placeholder: 'yourportfolio.com' }
];

/* Accept website addresses, add HTTPS when absent, and reject credentials or non-web schemes. */
function normalizeProfessionalUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return { valid: true, url: '' };
  if (/^[a-z][a-z\d+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw) && !/^[^/]+\.[^/:]+:\d+(?:\/|$)/.test(raw)) return { valid: false, url: '', message: 'Use a complete http or https website address.' };
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (!url.hostname.includes('.') && url.hostname !== 'localhost')) throw new Error('Invalid website');
    return { valid: true, url: url.href };
  } catch { return { valid: false, url: '', message: 'Enter a website address such as example.com or https://example.com.' }; }
}

function professionalLinkCard(type, link, index) {
  const custom = !type;
  const key = custom ? 'custom-' + index : type.key;
  const name = custom ? link.label || '' : type.name;
  const result = normalizeProfessionalUrl(link.url);
  const label = name || 'Custom link';
  return '<article class="professional-link-card' + (custom ? ' professional-link-card--custom' : '') + '" data-link-key="' + (custom ? 'custom' : type.key) + '"' + (custom ? ' data-link-id="' + escHtml(link.id) + '"' : '') + '><header><span class="professional-link-emblem" aria-hidden="true">' + (custom ? '↗' : type.icon) + '</span><span class="professional-link-kind">' + (custom ? 'YOUR WORK, YOUR LABEL' : 'PROFESSIONAL PROFILE') + '</span>' + (custom ? '<button type="button" class="professional-link-remove" data-remove-link aria-label="Remove ' + escHtml(label) + '">×</button>' : '') + '</header>' +
    (custom ? '<label class="form-label" for="link-label-' + key + '">Link label</label><input class="text-input professional-link-label" id="link-label-' + key + '" value="' + escHtml(name) + '" maxlength="80" placeholder="e.g. Code samples or Publications">' : '<h3>' + type.name + '</h3><p class="professional-link-description">' + type.description + '</p>') +
    '<label class="form-label" for="link-' + key + '">Website address</label><input type="text" inputmode="url" autocomplete="url" spellcheck="false" class="text-input professional-link-url" id="link-' + key + '" value="' + escHtml(link.url || '') + '" placeholder="' + (custom ? 'https://example.com/your-work' : type.placeholder) + '" aria-describedby="link-error-' + key + '"><p class="professional-link-error" id="link-error-' + key + '" hidden></p><footer><span class="professional-link-domain">' + (result.valid && result.url ? escHtml(new URL(result.url).hostname) : 'Ready when you are') + '</span><div><button type="button" class="professional-link-copy" data-copy-link' + (!result.url ? ' disabled' : '') + ' aria-label="Copy ' + escHtml(label) + ' link">Copy</button><a class="professional-link-open" data-open-link target="_blank" rel="noopener noreferrer"' + (result.url ? ' href="' + escHtml(result.url) + '"' : ' hidden') + ' aria-label="Open ' + escHtml(label) + ' in a new tab">Open</a></div></footer></article>';
}

function refreshProfessionalLinkCard(card, showErrors = true) {
  const input = card.querySelector('.professional-link-url');
  const label = card.querySelector('.professional-link-label');
  const result = normalizeProfessionalUrl(input.value);
  let message = result.valid ? '' : result.message;
  if (label && (label.value.trim() || input.value.trim()) && !result.url && result.valid) message = 'Add a website address or remove this custom card.';
  const labelError = label && input.value.trim() && !label.value.trim() ? 'Give this link a label.' : '';
  input.setCustomValidity(message);
  input.setAttribute('aria-invalid', String(!!message));
  if (label) { label.setCustomValidity(labelError); label.setAttribute('aria-invalid', String(!!labelError)); }
  const error = card.querySelector('.professional-link-error');
  error.textContent = message || labelError;
  error.hidden = !showErrors || !error.textContent;
  const open = card.querySelector('[data-open-link]');
  const name = label ? label.value.trim() || 'custom' : PROFESSIONAL_LINK_TYPES.find(type => type.key === card.dataset.linkKey).name;
  open.hidden = !result.url;
  if (result.url) open.href = result.url; else open.removeAttribute('href');
  open.setAttribute('aria-label', 'Open ' + name + ' in a new tab');
  const copy = card.querySelector('[data-copy-link]');
  copy.disabled = !result.url;
  copy.setAttribute('aria-label', 'Copy ' + name + ' link');
  card.querySelector('.professional-link-domain').textContent = result.url ? new URL(result.url).hostname : 'Ready when you are';
  return { ...result, valid: result.valid && !message && !labelError, label: label ? label.value.trim() : name };
}

function renderLinks() {
  const grid = document.getElementById('professional-links-grid');
  if (!grid) return;
  grid.innerHTML = PROFESSIONAL_LINK_TYPES.map(type => professionalLinkCard(type, { url: state.profile.links?.[type.key] || '' })).join('') +
    (Array.isArray(state.profile.customLinks) ? state.profile.customLinks : []).map((link, index) => professionalLinkCard(null, link, index)).join('');
  grid.querySelectorAll('.professional-link-card').forEach(card => refreshProfessionalLinkCard(card));
}

/* Validate the entire card set before saving; restore saved profile values if persistence fails. */
function saveLinks() {
  const cards = [...document.querySelectorAll('#professional-links-grid .professional-link-card')];
  const links = {};
  const customLinks = [];
  for (const card of cards) {
    const result = refreshProfessionalLinkCard(card);
    if (!result.valid) { card.querySelector(':invalid')?.reportValidity(); return; }
    if (card.dataset.linkKey === 'custom') {
      if (result.url) customLinks.push({ id: card.dataset.linkId, label: result.label, url: result.url });
    } else links[card.dataset.linkKey] = result.url;
  }
  const previous = { links: state.profile.links, customLinks: state.profile.customLinks };
  state.profile.links = links; state.profile.customLinks = customLinks;
  try { save(); }
  catch { state.profile.links = previous.links; state.profile.customLinks = previous.customLinks; document.getElementById('professional-links-status').textContent = 'Could not save links. Your edits are still here; please try again.'; return; }
  renderLinks(); renderProfileHero();
  if (typeof renderCareerStudioSummary === 'function') renderCareerStudioSummary('profile');
  document.getElementById('professional-links-status').textContent = 'Links saved. Open or copy them whenever you need.';
}

function wireProfessionalLinks() {
  const grid = document.getElementById('professional-links-grid');
  const status = document.getElementById('professional-links-status');
  document.getElementById('add-professional-link').onclick = () => {
    const index = uid();
    grid.insertAdjacentHTML('beforeend', professionalLinkCard(null, { id: index, label: '', url: '' }, index));
    grid.lastElementChild.querySelector('.professional-link-label').focus();
    status.textContent = 'Custom card added. Save links to keep your changes.';
  };
  grid.addEventListener('input', event => {
    const card = event.target.closest('.professional-link-card');
    if (card) { refreshProfessionalLinkCard(card); status.textContent = 'Unsaved changes. Choose Save links to keep them.'; }
  });
  grid.addEventListener('focusout', event => {
    if (!event.target.matches('.professional-link-url')) return;
    const result = normalizeProfessionalUrl(event.target.value);
    if (result.valid) event.target.value = result.url;
  });
  grid.addEventListener('click', async event => {
    const button = event.target.closest('[data-remove-link], [data-copy-link]');
    if (!button) return;
    const card = button.closest('.professional-link-card');
    if (button.hasAttribute('data-remove-link')) { card.remove(); document.getElementById('add-professional-link').focus(); status.textContent = 'Card removed from your draft. Save links to keep the change.'; return; }
    const input = card.querySelector('.professional-link-url');
    const result = normalizeProfessionalUrl(input.value);
    if (!result.valid || !result.url) return;
    try { await navigator.clipboard.writeText(result.url); status.textContent = 'Link copied to clipboard.'; }
    catch { input.value = result.url; input.focus(); input.select(); status.textContent = 'Clipboard access is unavailable. The link is selected so you can copy it manually.'; }
  });
}
