/*
 * Next-step summaries for the profile, resume, and learning views.
 * View renderers call these helpers after their containers are available.
 */

'use strict';

/* Build view-specific next steps from the profile and document data already saved in the workspace. */
function renderCareerStudioSummary(view) {
  if (view === 'profile') {
    const container = document.getElementById('profile-next-steps');
    if (!container) return;
    const profile = state.profile;
    const steps = [
      { title: 'Define your strengths', detail: 'Add the skills you can demonstrate.', href: '#profile-skills-panel', done: (profile.skills || []).length > 0 },
      { title: 'Tell your story', detail: 'Write a focused professional introduction.', href: '#profile-summary-panel', done: !!(profile.summary || '').trim() },
      { title: 'Show your work', detail: 'Connect a portfolio or professional profile.', href: '#profile-links-panel', done: Object.values(profile.links || {}).some(value => String(value || '').trim()) || (profile.customLinks || []).some(link => link.url) }
    ];
    container.innerHTML = '<div class="hub-panel-heading"><div><span class="hub-eyebrow">BUILD YOUR FOUNDATION</span><h2>Your experience. Ready to connect.</h2></div><span>' + steps.filter(step => step.done).length + ' of 3 foundations added</span></div><div class="profile-foundations">' + steps.map(step => '<a class="profile-foundation' + (step.done ? ' profile-foundation--done' : '') + '" href="' + step.href + '"><span class="foundation-mark" aria-hidden="true">' + (step.done ? '✓' : '+') + '</span><strong>' + step.title + '</strong><p>' + step.detail + '</p><span>' + (step.done ? 'Review & refine' : 'Get started') + '</span></a>').join('') + '</div>';
  }
  if (view === 'resume') {
    const container = document.getElementById('resume-library-summary');
    if (!container) return;
    const resumes = (state.resumes || []).length;
    const letters = (state.coverLetters || []).length;
    container.innerHTML = '<div><span class="hub-eyebrow">YOUR APPLICATION TOOLKIT</span><h2>Make every version count.</h2><p>Scan your experience, compare a real opportunity, and keep the right documents within reach.</p></div><div class="hub-document-totals"><a href="#resume-vault-panel"><strong>' + resumes + '</strong><span>saved resume' + (resumes === 1 ? '' : 's') + '</span></a><a href="#resume-cover-panel"><strong>' + letters + '</strong><span>cover letter' + (letters === 1 ? '' : 's') + '</span></a></div>';
  }
}

function wireCareerStudio() {
  document.getElementById('learning-search').addEventListener('input', renderLearning);
  document.getElementById('learning-progress-filter').addEventListener('change', renderLearning);
  document.getElementById('view-profile').addEventListener('focusout', () => queueMicrotask(() => renderCareerStudioSummary('profile')));
}
