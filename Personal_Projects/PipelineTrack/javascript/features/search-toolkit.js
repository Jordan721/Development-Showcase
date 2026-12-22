/* Application tasks, reusable interview stories, saved searches, and source outcomes. */
'use strict';

const APPLICATION_TASKS = ['Tailor resume', 'Attach portfolio', 'Request referral', 'Submit application', 'Send thank-you'];

function toolkitList(value) {
  return (Array.isArray(value) ? value : []).filter(item => item && typeof item === 'object' && typeof item.id === 'string');
}

function sourceOutcomes(jobs) {
  const groups = new Map();
  jobs.forEach(job => {
    const name = String(job.source || 'Unspecified').trim() || 'Unspecified';
    if (!groups.has(name)) groups.set(name, { name, saved: 0, applied: 0, interviews: 0, offers: 0 });
    const row = groups.get(name);
    row.saved++;
    const stages = new Set([job.stage, ...(job.stageHistory || []).filter(h => !h.observed).map(h => h.stage)]);
    // Later stages imply an application, but an archived/saved record alone does not.
    const submitted = !!job.dateApplied || ['applied', 'screening', 'interview', 'offer', 'declined', 'ghosted'].some(s => stages.has(s));
    if (submitted) row.applied++;
    if (stages.has('interview') || stages.has('offer')) row.interviews++;
    if (stages.has('offer')) row.offers++;
  });
  return [...groups.values()].sort((a, b) => b.interviews - a.interviews || b.applied - a.applied || a.name.localeCompare(b.name));
}

function toolkitSave(change, rollback) {
  change();
  try { save(); return true; }
  catch (error) { rollback(); toast('Could not save. Your previous data is unchanged in this view. Export a backup and free browser storage.', 'error'); return false; }
}

function renderApplicationTasks(job) {
  const root = document.getElementById('job-workspace-tools');
  if (!root) return;
  const section = document.createElement('details');
  section.className = 'job-tool';
  const tasks = Array.isArray(job.applicationTasks) ? job.applicationTasks.filter(t => t && typeof t.text === 'string').map(t => ({ id: t.id || uid(), text: t.text, done: t.done === true })) : APPLICATION_TASKS.map(text => ({ id: uid(), text, done: false }));
  section.innerHTML = `${jobToolHeading('Application checklist', 'Small steps for this opportunity.', 'archive')}<div class="job-tool-body"><p data-task-progress role="status"></p><div data-task-list></div><form class="toolkit-inline"><label class="sr-only" for="application-task-text">New application task</label><input id="application-task-text" class="text-input" maxlength="180" placeholder="Add a task" required><button class="btn-secondary">Add task</button></form></div>`;
  const draw = () => {
    section.querySelector('[data-task-progress]').textContent = `${tasks.filter(t => t.done).length} of ${tasks.length} complete`;
    const list = section.querySelector('[data-task-list]');
    list.replaceChildren();
    tasks.forEach((task, index) => {
      const row = document.createElement('div'); row.className = 'toolkit-task';
      const label = document.createElement('label');
      const check = document.createElement('input'); check.type = 'checkbox'; check.checked = task.done === true;
      label.append(check, document.createTextNode(' ' + task.text));
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'btn-ghost'; remove.textContent = 'Remove'; remove.setAttribute('aria-label', 'Remove task: ' + task.text);
      const persist = mutate => {
        const before = JSON.parse(JSON.stringify(tasks)); const prior = job.applicationTasks;
        if (!toolkitSave(() => { mutate(); job.applicationTasks = tasks; }, () => { tasks.splice(0, tasks.length, ...before); job.applicationTasks = prior; })) draw();
        else draw();
      };
      check.onchange = () => persist(() => { task.done = check.checked; });
      remove.onclick = () => persist(() => tasks.splice(index, 1));
      row.append(label, remove); list.append(row);
    });
  };
  section.querySelector('form').onsubmit = event => {
    event.preventDefault(); const input = section.querySelector('#application-task-text'); const text = input.value.trim();
    if (!text) return;
    const prior = job.applicationTasks;
    if (toolkitSave(() => { tasks.push({ id: uid(), text, done: false }); job.applicationTasks = tasks; }, () => { tasks.pop(); job.applicationTasks = prior; })) input.value = '';
    draw();
  };
  root.prepend(section); draw();
}

function renderStoryBank() {
  const root = document.getElementById('star-story-bank');
  if (!root) return;
  const stories = toolkitList(state.profile.starStories);
  const query = root.querySelector('[data-story-search]').value.trim().toLowerCase();
  const list = root.querySelector('[data-story-list]'); list.replaceChildren();
  stories.filter(s => [s.title, s.tags, s.situation, s.task, s.action, s.result].join(' ').toLowerCase().includes(query)).forEach(story => {
    const card = document.createElement('details'); card.className = 'toolkit-story';
    card.innerHTML = `<summary>${escHtml(story.title || 'Untitled story')} <small>${escHtml(story.tags || '')}</small></summary><div>${['situation', 'task', 'action', 'result'].map(key => `<p><strong>${key[0].toUpperCase() + key.slice(1)}</strong></p><p class="toolkit-prose">${escHtml(story[key] || '')}</p>`).join('')}</div><button type="button" class="btn-secondary" data-edit>Edit story</button> <button type="button" class="btn-ghost" data-delete>Delete story</button>`;
    card.querySelector('[data-edit]').onclick = () => {
      const form = root.querySelector('form'); form.dataset.editId = story.id;
      form.parentElement.open = true;
      ['title', 'tags', 'situation', 'task', 'action', 'result'].forEach(key => { form.elements[key].value = story[key] || ''; });
      form.elements.title.focus();
    };
    card.querySelector('[data-delete]').onclick = () => {
      if (!confirm('Delete this interview story?')) return;
      const prior = state.profile.starStories;
      if (toolkitSave(() => { state.profile.starStories = stories.filter(s => s.id !== story.id); }, () => { state.profile.starStories = prior; })) {
        const form = root.querySelector('form'); if (form.dataset.editId === story.id) { form.reset(); delete form.dataset.editId; }
        renderStoryBank();
      }
    };
    list.append(card);
  });
  if (!list.children.length) list.textContent = stories.length ? 'No matching stories.' : 'Save an example of your work to reuse in interview preparation.';
}

function mountStoryBank() {
  const root = document.createElement('section'); root.id = 'star-story-bank'; root.className = 'profile-card toolkit-panel';
  root.innerHTML = `<h2>STAR story bank</h2><p>Keep concrete examples of your work. Tag skills to find the right story before an interview.</p><label class="form-label" for="story-search">Find a story or skill</label><input id="story-search" class="text-input" data-story-search type="search" placeholder="Search stories and skill tags"><div data-story-list></div><details><summary>Add or edit a story</summary><form><div class="job-tool-grid">${['title', 'tags', 'situation', 'task', 'action', 'result'].map(key => `<label class="job-tool-field"><span>${({ title: 'Story title', tags: 'Skill tags (comma separated)', situation: 'Situation — what was happening?', task: 'Task — what were you responsible for?', action: 'Action — what did you do?', result: 'Result — what changed?' })[key]}</span>${['title', 'tags'].includes(key) ? `<input class="text-input" name="${key}" maxlength="200" ${key === 'title' ? 'required' : ''}>` : `<textarea class="text-area" name="${key}" rows="3" maxlength="6000"></textarea>`}</label>`).join('')}</div><div class="toolkit-inline"><button class="btn-primary">Save story</button><button class="btn-ghost" type="reset">Clear editor</button></div></form></details>`;
  document.getElementById('view-profile').append(root);
  root.querySelector('[data-story-search]').oninput = renderStoryBank;
  const form = root.querySelector('form');
  form.onreset = () => { delete form.dataset.editId; };
  form.onsubmit = event => {
    event.preventDefault(); if (!form.elements.title.value.trim()) return;
    const stories = toolkitList(state.profile.starStories); const prior = state.profile.starStories;
    const story = { id: form.dataset.editId || uid(), ...Object.fromEntries(['title', 'tags', 'situation', 'task', 'action', 'result'].map(key => [key, form.elements[key].value.trim()])) };
    const next = stories.filter(s => s.id !== story.id); next.push(story);
    if (toolkitSave(() => { state.profile.starStories = next; }, () => { state.profile.starStories = prior; })) { form.reset(); renderStoryBank(); toast('Story saved.', 'success'); }
  };
  renderStoryBank();
}

function renderSavedSearches() {
  const list = document.getElementById('saved-search-list'); if (!list) return;
  const searches = toolkitList(state.profile.savedSearches); list.replaceChildren();
  searches.forEach(search => {
    const row = document.createElement('div'); row.className = 'toolkit-inline';
    const apply = document.createElement('button'); apply.type = 'button'; apply.className = 'btn-secondary'; apply.textContent = search.name || 'Saved search';
    apply.onclick = () => {
      boardSearch = typeof search.query === 'string' ? search.query : '';
      boardFilterStage = STAGES.includes(search.stage) ? search.stage : '';
      boardFilterWorkType = search.workType || ''; boardFilterSeniority = search.seniority || '';
      boardPeriod = ['all', 'week', 'month', 'year'].includes(search.period) ? search.period : 'all';
      boardSortTable = search.sort || 'date-desc';
      document.getElementById('show-archived').checked = search.showArchived === true;
      [['board-filter-stage', boardFilterStage], ['board-filter-work-type', boardFilterWorkType], ['board-filter-seniority', boardFilterSeniority], ['board-sort-table', boardSortTable]].forEach(([id, value]) => { document.getElementById(id).value = value; });
      renderBoard(); document.getElementById('board-search').focus(); toast('Search applied.', 'success');
    };
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'btn-ghost'; remove.textContent = 'Delete'; remove.setAttribute('aria-label', 'Delete saved search: ' + search.name);
    remove.onclick = () => { const prior = state.profile.savedSearches; if (toolkitSave(() => { state.profile.savedSearches = searches.filter(s => s.id !== search.id); }, () => { state.profile.savedSearches = prior; })) renderSavedSearches(); };
    row.append(apply, remove); list.append(row);
  });
  if (!searches.length) list.textContent = 'No saved searches yet. Set your board filters, then save them below.';
}

function renderSourceOutcomes() {
  const root = document.getElementById('source-outcomes'); if (!root) return;
  const rows = sourceOutcomes(getJobsForPeriod(anPeriod));
  const applications = rows.reduce((sum, row) => sum + row.applied, 0);
  root.innerHTML = `<header class="resume-performance-heading"><div><span class="an-eyebrow">FOLLOW YOUR CONNECTIONS</span><h2>Which sources lead to interviews?</h2><p>See how each route into your search is working.</p></div><div class="resume-performance-total"><strong>${rows.length}</strong><span>source${rows.length === 1 ? '' : 's'} · ${applications} applications</span></div></header>
    ${rows.length ? `<div class="source-outcomes-grid">${rows.map(row => {
      const rate = row.applied ? Math.round(row.interviews / row.applied * 100) : null;
      return `<article class="source-outcome-card"><div class="source-outcome-heading"><span class="source-outcome-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10 6-4M9 14l6 4"/></svg></span><h3>${escHtml(row.name)}</h3>${row.applied > 0 && row.applied < 10 ? '<span class="source-sample-tag">Small sample</span>' : ''}</div>
        <div class="source-outcome-rate"><div><span>Interview rate</span><strong>${rate === null ? '—' : rate + '%'}</strong></div><span>${row.applied ? `${row.interviews} of ${row.applied} applications` : 'No applications yet'}</span></div>
        <div class="source-outcome-track" aria-hidden="true"><i style="width:${rate || 0}%"></i></div>
        <dl class="source-outcome-counts">${[['Tracked', row.saved], ['Applications', row.applied], ['Interviews', row.interviews], ['Offers', row.offers]].map(([label, count]) => `<div><dt>${label}</dt><dd>${count}</dd></div>`).join('')}</dl></article>`;
    }).join('')}</div>` : '<div class="resume-performance-empty"><span class="an-eyebrow">FIND YOUR NEXT OPENING</span><h3>Every opportunity starts somewhere.</h3><p>Add applications and their sources to see results here.</p></div>'}
    <details class="resume-performance-method"><summary>How source results are counted</summary><p>Uses jobs added in the selected analytics period. Interviews include offers and recorded interview history; older records without history may undercount. Saved or archived records alone are excluded from the application count and interview-rate denominator.</p><p>Samples below ten applications are labeled small. Different roles and application timing affect comparisons; these outcomes do not prove one source is better.</p></details>`;
}

const toolkitDetailBase = window.openJobDetail;
window.openJobDetail = function (id, ...args) {
  toolkitDetailBase(id, ...args);
  const job = state.jobs.find(j => j.id === id); if (!job) return;
  renderApplicationTasks(job);
  const root = document.getElementById('job-workspace-tools');
  const link = document.createElement('button'); link.type = 'button'; link.className = 'btn-secondary'; link.textContent = 'Find a STAR story for this interview';
  link.onclick = () => { closeModal('modal-detail'); navigate('profile'); renderStoryBank(); document.getElementById('star-story-bank').scrollIntoView({ block: 'start' }); document.getElementById('story-search').focus(); };
  root.querySelector('#prep-rounds')?.before(link);
};
const toolkitAnalyticsBase = window.renderAnalytics;
window.renderAnalytics = function (...args) { toolkitAnalyticsBase(...args); renderSourceOutcomes(); };
const toolkitProfileBase = window.renderProfile;
window.renderProfile = function (...args) { toolkitProfileBase(...args); renderStoryBank(); renderSavedSearches(); };

document.addEventListener('DOMContentLoaded', () => {
  mountStoryBank();
  const sources = document.createElement('section'); sources.id = 'source-outcomes'; sources.className = 'toolkit-panel'; document.getElementById('view-analytics').append(sources);
  const searches = document.createElement('details'); searches.className = 'toolkit-panel';
  searches.innerHTML = '<summary>Saved job searches</summary><div id="saved-search-list"></div><form class="toolkit-inline"><label for="saved-search-name">Search name</label><input id="saved-search-name" class="text-input" maxlength="80" required placeholder="Remote roles to apply for"><button class="btn-secondary">Save current filters</button></form>';
  document.querySelector('.board-search-bar').after(searches);
  searches.querySelector('form').onsubmit = event => {
    event.preventDefault(); const input = document.getElementById('saved-search-name'); const name = input.value.trim(); if (!name) return;
    const prior = state.profile.savedSearches;
    const search = { id: uid(), name, query: boardSearch, stage: boardFilterStage, workType: boardFilterWorkType, seniority: boardFilterSeniority, period: boardPeriod, sort: boardSortTable, showArchived: document.getElementById('show-archived').checked };
    if (toolkitSave(() => { state.profile.savedSearches = [...toolkitList(prior), search]; }, () => { state.profile.savedSearches = prior; })) { input.value = ''; renderSavedSearches(); }
  };
  renderSavedSearches(); renderSourceOutcomes();
});
