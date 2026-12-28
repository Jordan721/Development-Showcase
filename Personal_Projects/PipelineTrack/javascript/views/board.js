/*
 * Job board layouts, filters, drag/drop, job details, add/edit forms, and comparisons.
 * Render helpers read shared state; edit actions persist through core/state.js.
 * Posting extraction feeds the separate smart-paste review workflow.
 */

'use strict';

/* ══════════════════════════════════════════════════════════
   BOARD (KANBAN)
   ══════════════════════════════════════════════════════════ */
const collapsedColumns = new Set(JSON.parse(localStorage.getItem('pt-collapsed-cols') || '[]'));
let compactWorkspace;

/* ── BULK SELECTION ────────────────────────────────────── */
let bulkSelectMode = false;
const bulkSelected = new Set();
let timelineEventFilter = 'all';

function setBulkMode(on) {
  bulkSelectMode = on;
  if (!on) bulkSelected.clear();
  updateBulkBar();
  const btn = document.getElementById('board-select-btn');
  const bar = document.getElementById('bulk-bar');
  if (btn) btn.classList.toggle('active', on);
  if (bar) bar.style.display = on ? '' : 'none';
  if (on) {
    const rs = document.getElementById('bulk-resume-select');
    if (rs) rs.innerHTML = '<option value="">Set resume…</option>' + (state.resumes || []).map(r => `<option value="${r.id}">${r.name}</option>`).join('');
  }
  renderBoard();
}

function updateBulkBar() {
  const count = document.getElementById('bulk-bar-count');
  if (count) count.textContent = `${bulkSelected.size} selected`;
}

function toggleBulkCard(card) {
  const id = card.dataset.jobId;
  if (bulkSelected.has(id)) bulkSelected.delete(id);
  else bulkSelected.add(id);
  const selected = bulkSelected.has(id);
  card.classList.toggle('bulk-selected', selected);
  card.setAttribute('aria-checked', String(selected));
  const check = card.querySelector('.bulk-check');
  if (check) check.classList.toggle('checked', selected);
  updateBulkBar();
}

function initBulkActions() {
  const selectBtn = document.getElementById('board-select-btn');
  const cancelBtn = document.getElementById('bulk-cancel-btn');
  const stageSelect = document.getElementById('bulk-stage-select');
  const resumeSelect = document.getElementById('bulk-resume-select');
  const deleteBtn = document.getElementById('bulk-delete-btn');
  const exportBtn = document.getElementById('bulk-export-btn');

  if (selectBtn) selectBtn.addEventListener('click', () => setBulkMode(!bulkSelectMode));
  if (cancelBtn) cancelBtn.addEventListener('click', () => setBulkMode(false));

  const selectAllBtn = document.getElementById('bulk-select-all-btn');
  if (selectAllBtn) selectAllBtn.addEventListener('click', () => {
    document.querySelectorAll('.job-card[data-job-id]').forEach(card => {
      const id = card.dataset.jobId;
      bulkSelected.add(id);
      card.classList.add('bulk-selected');
      if (card.getAttribute('role') === 'checkbox') card.setAttribute('aria-checked', 'true');
      const check = card.querySelector('.bulk-check');
      if (check) check.classList.add('checked');
    });
    updateBulkBar();
  });

  if (stageSelect) stageSelect.addEventListener('change', () => {
    const stage = stageSelect.value;
    if (!stage || !bulkSelected.size) return;
    bulkSelected.forEach(id => {
      const job = state.jobs.find(j => j.id === id);
      if (job) {
        job.stage = stage;
        if (stage === 'declined') job.declinedAt = new Date().toISOString();
        if (stage === 'ghosted') job.ghostedAt = new Date().toISOString();
      }
    });
    save();
    toast(`Moved ${bulkSelected.size} job${bulkSelected.size > 1 ? 's' : ''} to ${STAGE_LABELS[stage]}.`, 'success');
    if (stage === 'offer') setTimeout(launchConfetti, 200);
    stageSelect.value = '';
    setBulkMode(false);
  });

  if (resumeSelect) resumeSelect.addEventListener('change', () => {
    const id = resumeSelect.value;
    if (!id || !bulkSelected.size) return;
    const resume = (state.resumes || []).find(r => r.id === id);
    if (!resume) return;
    bulkSelected.forEach(jobId => {
      const job = state.jobs.find(j => j.id === jobId);
      if (job) {
        job.resumeVaultId = id;
        job.resumeFileName = resume.name;
      }
    });
    save();
    toast(`Set resume "${resume.name}" on ${bulkSelected.size} job${bulkSelected.size > 1 ? 's' : ''}.`, 'success');
    resumeSelect.value = '';
    setBulkMode(false);
  });

  if (deleteBtn) deleteBtn.addEventListener('click', () => {
    if (!bulkSelected.size) return;
    const ids = [...bulkSelected];
    const snapshots = ids.map(id => JSON.parse(JSON.stringify(state.jobs.find(j => j.id === id)))).filter(Boolean);
    state.jobs = state.jobs.filter(j => !ids.includes(j.id));
    save();
    setBulkMode(false);
    if (state.activeView === 'dashboard') renderDashboard();
    toast(`Deleted ${snapshots.length} job${snapshots.length > 1 ? 's' : ''}.`, '', {
      undo: () => {
        snapshots.forEach(s => state.jobs.push(s));
        save();
        renderBoard();
        if (state.activeView === 'dashboard') renderDashboard();
        toast('Undo: jobs restored.', 'success');
      }
    });
  });

  if (exportBtn) exportBtn.addEventListener('click', () => {
    if (!bulkSelected.size) return;
    const selected = state.jobs.filter(j => bulkSelected.has(j.id));
    const csvCell = v => {
      const s = String(v ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n') ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const headers = ['Role', 'Company', 'Location', 'Stage', 'Skill Fit', 'Job Fit', 'Posting Quality', 'Role Profile', 'Red Flags', 'Salary', 'Date Added', 'Additional Locations'];
    const rows = selected.map(j => [j.role, j.company, getJobLocations(j)[0] || '', j.stage, j.fitScore ?? '', j.jobFitScore ?? '', j.jobQualityScore ?? '', j.roleProfile || '', (j.redFlags || []).join('; '), j.salary, j.dateAdded, getJobLocations(j).slice(1).join('\n')].map(csvCell).join(','));
    const csv = [headers.join(','), ...rows].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], {
      type: 'text/csv;charset=utf-8;'
    }));
    a.download = `pipelinetrack-selected-${new Date().toLocaleDateString('en-CA')}.csv`;
    a.click();
    toast(`Exported ${selected.length} jobs.`, 'success');
  });
}

function boardInPeriod(job) {
  const d = new Date(job.dateAdded);
  const now = new Date();
  if (boardPeriod === 'week') {
    const start = new Date(now);
    start.setDate(now.getDate() - now.getDay());
    start.setHours(0, 0, 0, 0);
    return d >= start;
  }
  if (boardPeriod === 'month') {
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }
  if (boardPeriod === 'year') {
    return d.getFullYear() === now.getFullYear();
  }
  return true;
}

/* Apply search and categorical filters to the supplied job set so different board layouts can share the result. */
function applyBoardFilters(jobs) {
  let result = jobs;
  if (boardSearch.trim()) {
    const q = boardSearch.trim().toLowerCase();
    result = result.filter(j =>
      j.role.toLowerCase().includes(q) ||
      j.company.toLowerCase().includes(q) ||
      jobLocationText(j).toLowerCase().includes(q)
    );
  }
  if (boardFilterStage) result = result.filter(j => j.stage === boardFilterStage);
  if (boardFilterWorkType) result = result.filter(j => j.workType === boardFilterWorkType);
  if (boardFilterSeniority) result = result.filter(j => j.seniority === boardFilterSeniority);
  return result;
}

function sortTableJobs(jobs) {
  const s = [...jobs];
  if (boardSortTable === 'date-asc') s.sort((a, b) => new Date(a.dateAdded) - new Date(b.dateAdded));
  else if (boardSortTable === 'date-desc') s.sort((a, b) => new Date(b.dateAdded) - new Date(a.dateAdded));
  else if (boardSortTable === 'fit-desc') s.sort((a, b) => (b.fitScore != null ? b.fitScore : -1) - (a.fitScore != null ? a.fitScore : -1));
  else if (boardSortTable === 'fit-asc') s.sort((a, b) => (a.fitScore != null ? a.fitScore : 999) - (b.fitScore != null ? b.fitScore : 999));
  else if (boardSortTable === 'role-asc') s.sort((a, b) => a.role.localeCompare(b.role));
  else if (boardSortTable === 'company-asc') s.sort((a, b) => a.company.localeCompare(b.company));
  // pinned always float to top
  return s.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
}

function updateBoardFilterUI() {
  const hasFilters = boardSearch || boardFilterStage || boardFilterWorkType || boardFilterSeniority;
  const clearBtn = document.getElementById('board-clear-filters');
  if (clearBtn) clearBtn.style.display = hasFilters ? '' : 'none';
  const sortSel = document.getElementById('board-sort-table');
  const showSort = compactWorkspace ?.matches || boardLayout === 'table';
  if (sortSel) sortSel.style.display = showSort ? '' : 'none';
  const sortField = sortSel ? sortSel.closest('.board-sort-field') : null;
  if (sortField) sortField.style.display = showSort ? '' : 'none';
  const filterChips = document.getElementById('board-filter-chips');
  if (filterChips) filterChips.classList.toggle('has-board-sort', showSort);
  const dragHint = document.getElementById('board-drag-hint');
  if (dragHint) dragHint.style.display = (boardLayout === 'table' || boardLayout === 'timeline' || boardLayout === 'actions' || boardLayout === 'map') ? 'none' : '';
}

/* ── ACTION QUEUE HELPERS ───────────────────────────── */
const PM_STAGE_COLORS = {
  saved: 'var(--text-muted)',
  applied: 'var(--accent)',
  screening: '#a78bfa',
  interview: 'var(--yellow)',
  offer: 'var(--green)',
  declined: 'var(--red)',
  withdrew: '#f97316',
  ghosted: '#94a3b8',
  archived: 'var(--border)',
};

function pmCardHTML(job) {
  const cls = fitBadgeClass(job.fitScore);
  const label = fitBadgeLabel(job.fitScore);
  const accent = PM_STAGE_COLORS[job.stage] || 'var(--border)';
  const now = new Date();
  let timeInfo;
  if (job.deadline) {
    const days = Math.round((new Date(job.deadline + 'T00:00:00') - now) / 86400000);
    timeInfo = days < 0 ?
      `<span style="color:var(--red);font-weight:600">${Math.abs(days)}d overdue</span>` :
      `<span style="color:var(--yellow);font-weight:600">${days}d left</span>`;
  } else {
    const days = Math.floor((now - new Date(job.dateAdded)) / 86400000);
    timeInfo = days === 0 ? 'Today' : `${days}d ago`;
  }
  const urgency = deadlineUrgencyClass(job);
  const pinCls = job.pinned ? ' pinned-card' : '';
  const selectionCls = bulkSelectMode ? ' bulk-selectable' + (bulkSelected.has(job.id) ? ' bulk-selected' : '') : '';
  const selectionAttrs = bulkSelectMode ? ` role="checkbox" tabindex="0" aria-checked="${bulkSelected.has(job.id)}" aria-label="Select ${escHtml(job.role)} at ${escHtml(job.company)}"` : '';
  return `
    <div class="job-card pm-card${urgency ? ' ' + urgency : ''}${pinCls}${selectionCls}" data-job-id="${job.id}" data-stage="${job.stage}" draggable="false"${selectionAttrs} style="--card-accent:${accent}">
      ${bulkSelectMode ? `<span class="bulk-check${bulkSelected.has(job.id) ? ' checked' : ''}" aria-hidden="true">✓</span>` : `<button class="card-pin-btn${job.pinned ? ' pinned' : ''}" data-pin-id="${job.id}" title="${job.pinned ? 'Unpin' : 'Pin'} job" aria-label="${job.pinned ? 'Unpin' : 'Pin'} job" aria-pressed="${!!job.pinned}" draggable="false">&#128204;</button>
      <button class="card-delete-btn" data-delete-id="${job.id}" title="Delete job" draggable="false">&times;</button>`}
      <div class="pm-card-stage"><span class="pm-stage-dot stripe-${job.stage}"></span>${STAGE_LABELS[job.stage]}</div>
      <div class="job-card-role pm-card-role">${jobDepartmentBadge(job, true)} ${escHtml(job.role)}</div>
      <div class="job-card-company">${escHtml(job.company)}${job.location ? ' · ' + escHtml(job.location) : ''}</div>
      <div class="job-card-footer">
        <span class="job-card-date">${timeInfo}</span>
        <span class="fit-badge ${cls}" data-job-id="${job.id}">${label}</span>
      </div>
    </div>`;
}

function getDeadlineDays(job) {
  if (!job.deadline) return null;
  return Math.round((new Date(job.deadline + 'T00:00:00') - new Date()) / 86400000);
}

function stageSummaryHTML(jobs) {
  const scored = jobs.filter(j => j.fitScore != null);
  const avgFit = scored.length ? Math.round(scored.reduce((sum, j) => sum + Number(j.fitScore), 0) / scored.length) : null;
  const dueSoon = jobs.filter(j => {
    const days = getDeadlineDays(j);
    return days !== null && days <= boardDueSoonDays;
  }).length;
  const pinned = jobs.filter(j => j.pinned).length;
  const parts = [
    `<span title="Average fit score">${avgFit === null ? 'No avg fit' : 'Avg fit ' + avgFit + '%'}</span>`,
    dueSoon ? `<span class="col-stat-alert" title="Deadline within ${boardDueSoonDays} days">${dueSoon} due soon</span>` : '<span>No deadlines</span>',
  ];
  if (pinned) parts.push(`<span title="Pinned jobs">${pinned} pinned</span>`);
  return `<div class="kanban-col-stats">${parts.join('')}</div>`;
}

function actionDate(job) {
  let value = job.stage === 'saved' ? job.deadline : job.stage === 'applied' ? job.nextFollowUp || job.followUpDate : job[job.stage + 'Milestone'] ?.date;
  if (!value && job.stage === 'applied') {
    const applied = job.dateApplied || job.dateAdded;
    const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(applied || '') ? applied + 'T00:00:00' : applied);
    if (!Number.isFinite(date.getTime())) return null;
    date.setDate(date.getDate() + 7);
    date.setHours(0, 0, 0, 0);
    return date;
  }
  if (!value) return null;
  const date = new Date(String(value).slice(0, 10) + 'T00:00:00');
  return Number.isFinite(date.getTime()) ? date : null;
}

function actionTimingHTML(job) {
  const date = actionDate(job);
  if (!date) return '<span class="action-timing">' + ({
    saved: 'No application deadline',
    applied: 'Set a follow-up date',
    screening: 'Schedule your screening',
    interview: 'Schedule your interview',
    offer: 'Review your offer'
  } [job.stage] || 'No next action') + '</span>';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((date - today) / 86400000);
  const label = job.stage === 'saved' ? 'Apply' : job.stage === 'applied' ? 'Follow up' : job.stage === 'screening' ? 'Screening' : 'Interview';
  const when = days < 0 ? Math.abs(days) + 'd overdue' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + days + 'd';
  return '<span class="action-timing' + (days <= 0 ? ' action-timing--due' : '') + '">' + label + ': ' + when + ' · ' + escHtml(date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric'
  })) + '</span>';
}

function renderBoardActions(jobs) {
  if (!jobs.length) return emptyStateHTML('🔍', 'No results', 'Try adjusting your search or filters');
  const groups = [{
      title: 'Apply next',
      icon: '📨',
      stages: ['saved'],
      guidance: 'Tailor your resume and submit your application before the deadline.'
    },
    {
      title: 'Follow up',
      icon: '💬',
      stages: ['applied'],
      guidance: 'Check in on applications. Without a follow-up date, we suggest seven days after applying.'
    },
    {
      title: 'Prepare for interviews',
      icon: '🤝',
      stages: ['screening', 'interview'],
      guidance: 'Research the company and prepare for your next conversation.'
    },
    {
      title: 'Review offers',
      icon: '🎉',
      stages: ['offer'],
      guidance: 'Compare the details and decide on your next step.'
    },
  ];
  const closed = jobs.filter(j => ['declined', 'withdrew', 'ghosted', 'archived'].includes(j.stage));
  if (closed.length) groups.push({
    title: 'Completed & on hold',
    icon: '📦',
    stages: ['declined', 'withdrew', 'ghosted', 'archived'],
    guidance: 'These jobs have no active next step. Open a job to revisit its status.'
  });
  return '<div class="pm-wrapper action-queue"><div class="pm-workspace-intro"><div><span class="workspace-eyebrow">ACTION QUEUE</span><h2>Your next move, made clear.</h2><p>Drag cards to reorder or move between groups. Moving groups updates the job stage; Prepare uses Screening and Completed uses Archived. Pinned jobs stay first.</p></div><div class="pm-workspace-total"><strong>' + (jobs.length - closed.length) + '</strong><span>active opportunities</span></div></div><div class="action-grid">' + groups.map(group => {
    const items = jobs.filter(j => group.stages.includes(j.stage)).sort(compareActionQueueJobs);
    return '<section class="pm-quadrant action-group" data-action-stage="' + (group.stages.includes('archived') ? 'archived' : group.stages[0]) + '"><div class="pm-quadrant-header"><div class="pm-q-icon-wrap">' + group.icon + '</div><div class="pm-q-meta"><h3 class="pm-q-title">' + group.title + '</h3></div><span class="pm-q-count">' + items.length + '</span></div><p class="pm-q-guidance">' + group.guidance + '</p><div class="pm-cards">' + (items.length ? items.map(job => pmCardHTML(job).replace('<div class="job-card-footer">', actionTimingHTML(job) + '<div class="job-card-footer">')).join('') : '<div class="pm-empty-q"><strong>All clear here</strong><span>Jobs appear here as you update their stage.</span></div>') + '</div></section>';
  }).join('') + '</div></div>';
}

function actionQueueStages(stage) {
  return [
    ['saved'],
    ['applied'],
    ['screening', 'interview'],
    ['offer'],
    ['declined', 'withdrew', 'ghosted', 'archived']
  ].find(stages => stages.includes(stage));
}

function compareActionQueueJobs(a, b) {
  const rankA = Number.isFinite(a.actionQueueRank) ? a.actionQueueRank : Infinity;
  const rankB = Number.isFinite(b.actionQueueRank) ? b.actionQueueRank : Infinity;
  const dateA = actionDate(a);
  const dateB = actionDate(b);
  return Number(!!b.pinned) - Number(!!a.pinned) || rankA - rankB || (dateA ? dateA.getTime() : Infinity) - (dateB ? dateB.getTime() : Infinity) || (Number(b.fitScore) || 0) - (Number(a.fitScore) || 0);
}

/* Resolve the destination group and snapshot stage/order data before applying a draggable queue move. */
function moveActionQueueJob(id, targetStage, beforeId) {
  const job = state.jobs.find(job => job.id === id);
  const stages = actionQueueStages(targetStage);
  if (!job || !stages) return false;
  const before = beforeId ? state.jobs.find(job => job.id === beforeId) : null;
  if (beforeId === id || (beforeId && (!before || !stages.includes(before.stage)))) return false;
  const previousStage = job.stage;
  const nextStage = stages.includes(job.stage) ? job.stage : targetStage;
  const items = state.jobs.filter(item => item.id !== id && stages.includes(item.stage)).sort(compareActionQueueJobs);
  const snapshot = [job, ...items].map(item => ({
    id: item.id,
    stage: item.stage,
    stageHistory: (item.stageHistory || []).map(entry => ({
      ...entry
    })),
    rank: item.actionQueueRank,
    hadRank: Object.prototype.hasOwnProperty.call(item, 'actionQueueRank')
  }));
  const index = before ? items.findIndex(item => item.id === beforeId) : items.length;
  items.splice(index, 0, job);
  job.stage = nextStage;
  items.forEach((item, rank) => item.actionQueueRank = rank);
  save();
  renderBoard();
  toast(previousStage === nextStage ? 'Action queue reordered.' : `Moved to ${STAGE_LABELS[nextStage]}.`, 'success', {
    undo: () => {
      snapshot.forEach(entry => {
        const current = state.jobs.find(item => item.id === entry.id);
        if (!current) return;
        if (entry.id === id && current.stage === nextStage && current.stageHistory.length === entry.stageHistory.length + (previousStage === nextStage ? 0 : 1)) {
          current.stage = entry.stage;
          current.stageHistory = entry.stageHistory;
        }
        if (entry.hadRank) current.actionQueueRank = entry.rank;
        else delete current.actionQueueRank;
      });
      save();
      renderBoard();
    }
  });
  if (previousStage !== nextStage && MILESTONE_STAGES.includes(nextStage)) {
    setTimeout(() => {
      if (state.jobs.includes(job) && job.stage === nextStage) openStageMilestoneModal(job, nextStage);
    }, 350);
  }
  return true;
}

function wireActionQueueDragging(board) {
  if (bulkSelectMode) return;
  let draggedId = null;
  let suppressUntil = 0;
  const clear = () => board.querySelectorAll('.action-drop-target, .action-insert-before').forEach(el => el.classList.remove('action-drop-target', 'action-insert-before'));
  board.querySelectorAll('.job-card').forEach(card => {
    card.draggable = true;
    card.addEventListener('click', e => {
      if (Date.now() < suppressUntil) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
    card.addEventListener('dragstart', e => {
      if (e.target.closest('button')) {
        e.preventDefault();
        return;
      }
      draggedId = card.dataset.jobId;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedId);
    });
    card.addEventListener('dragend', () => {
      draggedId = null;
      suppressUntil = Date.now() + 250;
      card.classList.remove('dragging');
      clear();
    });
  });
  board.querySelectorAll('.action-group').forEach(group => {
    group.addEventListener('dragover', e => {
      if (!draggedId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      clear();
      group.classList.add('action-drop-target');
      const before = e.target.closest('.job-card');
      if (before && before.dataset.jobId !== draggedId) before.classList.add('action-insert-before');
    });
    group.addEventListener('dragleave', e => {
      if (!group.contains(e.relatedTarget)) clear();
    });
    group.addEventListener('drop', e => {
      if (!draggedId) return;
      e.preventDefault();
      const before = e.target.closest('.job-card');
      const id = draggedId;
      draggedId = null;
      suppressUntil = Date.now() + 250;
      clear();
      moveActionQueueJob(id, group.dataset.actionStage, before ? before.dataset.jobId : null);
    });
  });
}

/* Choose the current board layout after deriving the filtered job set and updating the controls. */
function renderBoard() {
  const showArchived = document.getElementById('show-archived').checked;
  const visibleStages = showArchived ? STAGES : STAGES.filter(s => s !== 'archived' && s !== 'declined' && s !== 'withdrew' && s !== 'ghosted');
  const board = document.getElementById('kanban-board');
  const periodJobs = applyBoardFilters(state.jobs.filter(boardInPeriod));

  // Sync filter inputs from state
  const searchEl = document.getElementById('board-search');
  if (searchEl && searchEl.value !== boardSearch) searchEl.value = boardSearch;

  // Apply layout class
  board.className = `kanban kanban--${compactWorkspace?.matches ? 'list' : boardLayout}`;

  // Update layout toggle buttons
  document.querySelectorAll('.layout-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.layout === boardLayout);
  });

  updateBoardFilterUI();

  // Wire period filter + layout buttons (must run for all layouts, including table)
  document.querySelectorAll('.board-filter').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.board-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      boardPeriod = btn.dataset.period;
      renderBoard();
    };
  });
  document.querySelectorAll('.layout-btn').forEach(btn => {
    btn.onclick = () => {
      boardLayout = btn.dataset.layout;
      localStorage.setItem('pt-board-layout', boardLayout);
      renderBoard();
    };
  });

  if (compactWorkspace ?.matches) {
    const jobs = sortTableJobs(periodJobs.filter(job => boardFilterStage || visibleStages.includes(job.stage)));
    board.innerHTML = jobs.length ? jobs.map(job => {
      const selected = bulkSelectMode && bulkSelected.has(job.id);
      const selection = bulkSelectMode ? `role="checkbox" aria-checked="${selected}"` : '';
      return `<button type="button" class="job-card mobile-job-card${selected ? ' bulk-selected' : ''}"
        data-job-id="${escHtml(job.id)}" ${selection}>
        <strong>${escHtml(job.role)}</strong>
        <span>${escHtml(job.company)}</span>
        <span class="mobile-job-meta">${STAGE_LABELS[job.stage] || ''}${job.fitScore == null ? '' : ` · ${escHtml(job.fitScore)}% fit`}</span>
      </button>`;
    }).join('') : '<p class="empty-msg">No jobs match this view.</p>';
    board.querySelectorAll('.mobile-job-card').forEach(card => {
      card.addEventListener('click', () => {
        if (bulkSelectMode) toggleBulkCard(card);
        else openJobDetail(card.dataset.jobId);
      });
    });
    wireSearchAndFilters();
    return;
  }

  if (boardLayout === 'table') {
    const visibleJobs = sortTableJobs(
      boardFilterStage ?
      periodJobs :
      periodJobs.filter(j => visibleStages.includes(j.stage))
    );
    board.innerHTML = renderBoardTable(visibleJobs);
    board.querySelectorAll('.table-row-clickable').forEach(row => {
      row.addEventListener('click', () => openJobDetail(row.dataset.jobId));
    });
    board.querySelectorAll('.table-pin-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const job = state.jobs.find(j => j.id === btn.dataset.pinId);
        if (job) {
          job.pinned = !job.pinned;
          save();
          renderBoard();
        }
      });
    });
    board.querySelectorAll('.table-stage-select').forEach(sel => {
      sel.addEventListener('change', e => {
        e.stopPropagation();
        const job = state.jobs.find(j => j.id === sel.dataset.jobId);
        if (job) {
          const newStage = sel.value;
          job.stage = newStage;
          if (newStage === 'declined') job.declinedAt = new Date().toISOString();
          if (newStage === 'ghosted') job.ghostedAt = new Date().toISOString();
          save();
          renderBoard();
          if (newStage === 'offer') setTimeout(launchConfetti, 200);
          if (MILESTONE_STAGES.includes(newStage)) setTimeout(() => openStageMilestoneModal(job, newStage), 350);
        }
      });
      sel.addEventListener('click', e => e.stopPropagation());
    });
    board.querySelectorAll('.table-delete-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const job = state.jobs.find(j => j.id === btn.dataset.deleteId);
        if (!job || !confirm(`Delete "${job.role}"?`)) return;
        state.jobs = state.jobs.filter(j => j.id !== btn.dataset.deleteId);
        save();
        renderBoard();
        toast(`"${job.role}" deleted.`, 'success');
      });
    });
    // Wire table sort header clicks
    board.querySelectorAll('[data-sort]').forEach(th => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        boardSortTable = key === 'fit-desc' && boardSortTable === 'fit-desc' ? 'fit-asc' :
          key === 'date-desc' && boardSortTable === 'date-desc' ? 'date-asc' : key;
        const sortSel = document.getElementById('board-sort-table');
        if (sortSel) sortSel.value = boardSortTable;
        renderBoard();
      });
    });
    wireSearchAndFilters();
    return;
  }

  if (boardLayout === 'timeline') {
    const visibleJobs = periodJobs.filter(j => visibleStages.includes(j.stage));
    board.innerHTML = renderBoardTimeline(visibleJobs);
    board.querySelectorAll('.tl-row[data-job-id]').forEach(row => {
      row.addEventListener('click', () => openJobDetail(row.dataset.jobId));
    });
    board.querySelectorAll('[data-timeline-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        timelineEventFilter = btn.dataset.timelineFilter;
        renderBoard();
      });
    });
    wireSearchAndFilters();
    return;
  }

  if (boardLayout === 'map') {
    const visibleJobs = periodJobs.filter(j => visibleStages.includes(j.stage));
    board.innerHTML = renderBoardMap(visibleJobs);
    wireMap(visibleJobs);
    wireSearchAndFilters();
    return;
  }

  if (boardLayout === 'actions') {
    const visibleJobs = periodJobs.filter(j => visibleStages.includes(j.stage));
    board.innerHTML = renderBoardActions(visibleJobs);
    wireActionQueueDragging(board);
    board.querySelectorAll('.card-delete-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const id = btn.dataset.deleteId;
        const job = state.jobs.find(j => j.id === id);
        if (!job) return;
        const snapshot = JSON.parse(JSON.stringify(job));
        state.jobs = state.jobs.filter(j => j.id !== id);
        save();
        renderBoard();
        if (state.activeView === 'dashboard') renderDashboard();
        toast(`"${job.role}" deleted.`, '', {
          undo: () => {
            state.jobs.push(snapshot);
            save();
            renderBoard();
            if (state.activeView === 'dashboard') renderDashboard();
            toast('Undo: job restored.', 'success');
          }
        });
      });
    });
    board.querySelectorAll('.card-pin-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const id = btn.dataset.pinId;
        const job = state.jobs.find(j => j.id === id);
        if (!job) return;
        job.pinned = !job.pinned;
        save();
        renderBoard();
      });
    });
    board.querySelectorAll('.job-card').forEach(card => {
      card.addEventListener('click', () => {
        if (bulkSelectMode) toggleBulkCard(card);
        else openJobDetail(card.dataset.jobId);
      });
      card.addEventListener('keydown', e => {
        if (bulkSelectMode && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          toggleBulkCard(card);
        }
      });
    });
    wireSearchAndFilters();
    if (typeof animateBoardCards === 'function') animateBoardCards();
    return;
  }

  // columns layout
  board.innerHTML = visibleStages.map(stage => {
    const jobs = periodJobs.filter(j => j.stage === stage);
    const collapsed = collapsedColumns.has(stage);
    return `
      <div class="kanban-col${collapsed ? ' kanban-col--collapsed' : ''}" data-stage="${stage}">
        <div class="col-stripe stripe-${stage}"></div>
        <div class="kanban-col-header kanban-col-header--clickable" data-collapse-stage="${stage}" title="${collapsed ? 'Expand' : 'Collapse'} column">
          <span class="kanban-col-title-group">
            <span class="kanban-col-header-label"><span class="stage-emoji">${STAGE_EMOJIS[stage] || ''}</span>${STAGE_LABELS[stage]}</span>
            ${!collapsed ? stageSummaryHTML(jobs) : ''}
          </span>
          <span class="kanban-col-count">${jobs.length}</span>
          <button class="kanban-col-add" data-add-stage="${stage}" title="Add job to ${STAGE_LABELS[stage]}" aria-label="Add job to ${STAGE_LABELS[stage]}">+</button>
          <span class="kanban-col-collapse-icon">${collapsed ? '›' : '‹'}</span>
        </div>
        <div class="kanban-col-body" data-stage="${stage}">
          ${jobs.length === 0
            ? emptyStateHTML('📭', 'No jobs here', 'Drag a card here to move a job to this stage')
            : jobs.map(j => jobCardHTML(j)).join('')}
        </div>
      </div>`;
  }).join('');

  board.querySelectorAll('.kanban-col-header--clickable').forEach(header => {
    header.addEventListener('click', () => {
      const stage = header.dataset.collapseStage;
      if (collapsedColumns.has(stage)) {
        collapsedColumns.delete(stage);
      } else {
        collapsedColumns.add(stage);
      }
      localStorage.setItem('pt-collapsed-cols', JSON.stringify([...collapsedColumns]));
      const scrollLeft = board.scrollLeft;
      renderBoard();
      board.scrollLeft = scrollLeft;
    });
  });

  board.querySelectorAll('.kanban-col-add').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      openAddJobModal(null, {
        stage: btn.dataset.addStage || 'saved'
      });
    });
  });

  const dropSelector = '.kanban-col-body';
  let draggedJobId = null;

  board.querySelectorAll('.card-delete-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const id = btn.dataset.deleteId;
      const job = state.jobs.find(j => j.id === id);
      if (!job) return;
      const snapshot = JSON.parse(JSON.stringify(job));
      state.jobs = state.jobs.filter(j => j.id !== id);
      save();
      renderBoard();
      if (state.activeView === 'dashboard') renderDashboard();
      toast(`"${job.role}" deleted.`, '', {
        undo: () => {
          state.jobs.push(snapshot);
          save();
          renderBoard();
          if (state.activeView === 'dashboard') renderDashboard();
          toast('Undo: job restored.', 'success');
        }
      });
    });
  });

  board.querySelectorAll('.card-pin-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const id = btn.dataset.pinId;
      const job = state.jobs.find(j => j.id === id);
      if (!job) return;
      job.pinned = !job.pinned;
      save();
      renderBoard();
    });
  });

  board.querySelectorAll('.job-card').forEach(card => {
    card.addEventListener('click', e => {
      if (bulkSelectMode) {
        const id = card.dataset.jobId;
        if (bulkSelected.has(id)) bulkSelected.delete(id);
        else bulkSelected.add(id);
        updateBulkBar();
        card.classList.toggle('bulk-selected', bulkSelected.has(id));
        card.querySelector('.bulk-check') ?.classList.toggle('checked', bulkSelected.has(id));
        return;
      }
      openJobDetail(card.dataset.jobId);
    });

    card.addEventListener('dragstart', e => {
      draggedJobId = card.dataset.jobId;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedJobId);
    });

    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
      board.querySelectorAll(dropSelector).forEach(b => b.classList.remove('drag-over'));
    });
  });

  board.querySelectorAll(dropSelector).forEach(body => {
    const targetStage = body.dataset.stage;

    body.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });

    body.addEventListener('dragenter', e => {
      e.preventDefault();
      body.classList.add('drag-over');
    });

    body.addEventListener('dragleave', e => {
      if (!body.contains(e.relatedTarget)) body.classList.remove('drag-over');
    });

    body.addEventListener('drop', e => {
      e.preventDefault();
      body.classList.remove('drag-over');
      if (!draggedJobId) return;
      const job = state.jobs.find(j => j.id === draggedJobId);
      if (job && job.stage !== targetStage) {
        job.stage = targetStage;
        if (targetStage === 'declined') job.declinedAt = new Date().toISOString();
        if (targetStage === 'ghosted') job.ghostedAt = new Date().toISOString();
        save();
        renderBoard();
        toast(`${STAGE_EMOJIS[targetStage] || ''} Moved to ${STAGE_LABELS[targetStage]}.`, 'success');
        if (targetStage === 'offer') setTimeout(launchConfetti, 200);
        if (MILESTONE_STAGES.includes(targetStage)) setTimeout(() => openStageMilestoneModal(job, targetStage), 350);
      }
      draggedJobId = null;
    });
  });

  // Collapsed columns as drop zones
  board.querySelectorAll('.kanban-col--collapsed').forEach(col => {
    const targetStage = col.dataset.stage;

    col.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });

    col.addEventListener('dragenter', e => {
      e.preventDefault();
      col.classList.add('drag-over');
    });

    col.addEventListener('dragleave', e => {
      if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
    });

    col.addEventListener('drop', e => {
      e.preventDefault();
      col.classList.remove('drag-over');
      if (!draggedJobId) return;
      const job = state.jobs.find(j => j.id === draggedJobId);
      if (job && job.stage !== targetStage) {
        job.stage = targetStage;
        if (targetStage === 'declined') job.declinedAt = new Date().toISOString();
        if (targetStage === 'ghosted') job.ghostedAt = new Date().toISOString();
        save();
        renderBoard();
        toast(`${STAGE_EMOJIS[targetStage] || ''} Moved to ${STAGE_LABELS[targetStage]}.`, 'success');
        if (targetStage === 'offer') setTimeout(launchConfetti, 200);
        if (MILESTONE_STAGES.includes(targetStage)) setTimeout(() => openStageMilestoneModal(job, targetStage), 350);
      }
      draggedJobId = null;
    });
  });

  wireSearchAndFilters();
  if (typeof animateBoardCards === 'function') animateBoardCards();
}

function wireSearchAndFilters() {
  const searchEl = document.getElementById('board-search');
  const stageEl = document.getElementById('board-filter-stage');
  const workEl = document.getElementById('board-filter-work-type');
  const senEl = document.getElementById('board-filter-seniority');
  const sortEl = document.getElementById('board-sort-table');
  const clearBtn = document.getElementById('board-clear-filters');

  if (searchEl) searchEl.oninput = () => {
    boardSearch = searchEl.value;
    renderBoard();
  };
  if (stageEl) stageEl.onchange = () => {
    boardFilterStage = stageEl.value;
    renderBoard();
  };
  if (workEl) workEl.onchange = () => {
    boardFilterWorkType = workEl.value;
    renderBoard();
  };
  if (senEl) senEl.onchange = () => {
    boardFilterSeniority = senEl.value;
    renderBoard();
  };
  if (sortEl) sortEl.onchange = () => {
    boardSortTable = sortEl.value;
    renderBoard();
  };
  if (clearBtn) clearBtn.onclick = () => {
    boardSearch = '';
    boardFilterStage = '';
    boardFilterWorkType = '';
    boardFilterSeniority = '';
    if (searchEl) searchEl.value = '';
    if (stageEl) stageEl.value = '';
    if (workEl) workEl.value = '';
    if (senEl) senEl.value = '';
    renderBoard();
  };
}

function renderBoardTable(jobs) {
  if (!jobs.length) return emptyStateHTML('⌕', 'No opportunities found', 'Adjust your filters or add a job to start comparing opportunities.');
  const heading = (label, key) => `<button class="table-sort-btn" data-sort="${key}">${label} ${boardSortTable.split('-')[0] === key.split('-')[0] ? boardSortTable.endsWith('asc') ? '↑' : '↓' : '↕'}</button>`;
  const sortState = key => boardSortTable.startsWith(key + '-') ? boardSortTable.endsWith('asc') ? 'ascending' : 'descending' : 'none';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return `<div class="board-view-heading"><div><span class="workspace-eyebrow">OPPORTUNITY COMPARISON</span><h2>Find the roles worth your attention.</h2><p>Compare fit, timing, and work arrangements. Pin your favorites or update a stage directly.</p></div><span>${jobs.length} opportunities</span></div>
  <div class="board-table-scroll"><table class="board-table"><caption class="table-sr-only">Job opportunities, sorted by ${escHtml(boardSortTable)}</caption>
    <thead><tr><th class="table-th" aria-sort="${sortState('role')}">${heading('Opportunity','role-asc')}<br>${heading('Company','company-asc')}</th><th class="table-th">Stage</th><th class="table-th">Work arrangement</th><th class="table-th">Salary</th><th class="table-th" aria-sort="${sortState('fit')}">${heading('Skill fit','fit-desc')}</th><th class="table-th" aria-sort="${sortState('date')}">${heading('Added','date-desc')}</th><th class="table-th">Deadline</th><th class="table-th">Actions</th></tr></thead>
    <tbody>${jobs.map((job,i) => {
      const date = job.deadline ? new Date(job.deadline + 'T00:00:00') : null;
      const deadlineLabel = !date ? 'No deadline' : date < today ? 'Overdue' : date.getTime() === today.getTime() ? 'Due today' : formatDate(job.deadline);
      return `<tr class="table-row-clickable${job.pinned ? ' table-row-pinned' : ''}" data-stage="${job.stage}" data-job-id="${escHtml(job.id)}" style="animation-delay:${Math.min(i,12)*20}ms">
        <td class="table-td table-td-role" data-label="Opportunity"><button class="table-open-btn" aria-label="Open ${escHtml(job.role)}">${jobDepartmentBadge(job, true)} ${escHtml(job.role)}</button><span class="table-company">${escHtml(job.company)}</span><span class="table-location">${escHtml(job.location || 'Location not specified')}</span></td>
        <td class="table-td" data-label="Stage"><select aria-label="Stage for ${escHtml(job.role)}" class="table-stage-select stage-select-${job.stage}" data-job-id="${escHtml(job.id)}">${STAGES.map(s=>`<option value="${s}"${s===job.stage?' selected':''}>${STAGE_LABELS[s]}</option>`).join('')}</select></td>
        <td class="table-td" data-label="Work arrangement"><span class="table-tag">${escHtml(job.workType || 'Not specified')}</span>${hybridDaysLabel(job) ? `<span class="table-location">${escHtml(hybridDaysLabel(job))}</span>` : ''}${jobDurationLabel(job) ? `<span class="table-location">${escHtml(jobDurationLabel(job))}</span>` : ''}</td>
        <td class="table-td table-muted" data-label="Salary">${escHtml(formatSalary(job.salary) || 'Not listed')}</td>
        <td class="table-td" data-label="Skill fit"><span class="fit-badge ${fitBadgeClass(job.fitScore)}">${fitBadgeLabel(job.fitScore)}</span></td>
        <td class="table-td table-muted" data-label="Added">${formatDate(job.dateAdded)}</td>
        <td class="table-td" data-label="Deadline"><span class="table-deadline${date && date < today ? ' is-overdue' : date && date.getTime() === today.getTime() ? ' is-today' : ''}">${deadlineLabel}</span>${date && date <= today ? `<span class="table-location">${formatDate(job.deadline)}</span>` : ''}</td>
        <td class="table-td table-actions" data-label="Actions"><button class="table-pin-btn" data-pin-id="${escHtml(job.id)}" aria-pressed="${!!job.pinned}" aria-label="${job.pinned?'Unpin':'Pin'} ${escHtml(job.role)}" title="${job.pinned?'Unpin':'Pin'} job">${job.pinned?'★':'☆'}</button><button class="table-delete-btn" data-delete-id="${escHtml(job.id)}" aria-label="Delete ${escHtml(job.role)}" title="Delete job">×</button></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

function fitRingHTML(score) {
  const cls = fitBadgeClass(score);
  const label = fitBadgeLabel(score);
  return `<span class="fit-badge ${cls}" title="Fit score${score != null ? ': ' + score + '%' : ''}">${label}</span>`;
}

function deadlineUrgencyClass(job) {
  if (!job.deadline) return '';
  const days = Math.round((new Date(job.deadline + 'T00:00:00') - new Date()) / 86400000);
  if (days < 0) return 'deadline-overdue';
  if (days === 0) return 'deadline-today';
  if (days <= 2) return 'deadline-soon';
  if (days <= 7) return 'deadline-week';
  return '';
}

function isHybridWorkType(workType) {
  return /\bhybrid\b/i.test(workType || '');
}

function hybridDaysLabel(job) {
  return isHybridWorkType(job.workType) && job.hybridDays ? job.hybridDays : '';
}

function isDurationJobType(jobType) {
  return /\b(contract|temporary)\b/i.test(jobType || '');
}

function jobDurationLabel(job) {
  return isDurationJobType(job.jobType) && job.duration ? job.duration : '';
}

function setJobDurationValue(value) {
  const input = document.getElementById('job-duration');
  const summary = document.getElementById('job-duration-summary');
  if (!input || !summary) return;
  input.value = value || '';
  summary.textContent = value || 'Pick duration';
}

function updateJobDurationVisibility(clearWhenHidden = false) {
  const jobTypeEl = document.getElementById('job-type');
  const group = document.getElementById('job-duration-group');
  const input = document.getElementById('job-duration');
  if (!jobTypeEl || !group || !input) return;
  const show = isDurationJobType(jobTypeEl.value);
  group.style.display = show ? '' : 'none';
  if (!show && clearWhenHidden) setJobDurationValue('');
  if (jobTypeEl.value === 'Contract-to-hire') document.getElementById('job-conversion-section').open = true;
}

function updateConversionSalaryPreview(detectPeriod = false) {
  const input = document.getElementById('job-conversion-salary');
  const period = document.getElementById('job-conversion-period');
  const split = splitSalaryAndPayPeriod(input.value.trim());
  if (detectPeriod && !split.payPeriodInferred) period.value = split.payPeriod;
  document.getElementById('job-conversion-salary-preview').textContent = input.value.trim() ?
    'Preview: ' + formatSalaryWithPayPeriod(split.salary, period.value) : 'Enter expected or agreed pay, then confirm its pay period.';
}

function resetContractConversion(job) {
  const conversion = normalizeContractConversion(job?.contractConversion);
  for (const [field, key] of [['status', 'status'], ['type', 'jobType'], ['date', 'date'], ['notes', 'notes']]) {
    document.getElementById('job-conversion-' + field).value = conversion?.[key] || '';
  }
  const pay = splitSalaryAndPayPeriod(conversion?.salary || '');
  document.getElementById('job-conversion-salary').value = pay.salary;
  document.getElementById('job-conversion-period').value = conversion?.salary ? pay.payPeriod : 'year';
  document.getElementById('job-conversion-section').open = Boolean(conversion || job?.jobType === 'Contract-to-hire');
  document.getElementById('job-conversion-salary').oninput = () => updateConversionSalaryPreview(true);
  document.getElementById('job-conversion-period').onchange = () => updateConversionSalaryPreview();
  updateConversionSalaryPreview();
}

function openJobDurationModal() {
  const current = document.getElementById('job-duration') ?.value || '';
  const count = document.getElementById('job-duration-count');
  const unit = document.getElementById('job-duration-unit');
  document.querySelectorAll('#job-duration-presets .duration-preset').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.duration === current);
  });
  const match = current.match(/^\s*(\d+)\s*(week|weeks|wk|wks|month|months|mo|mos|year|years|yr|yrs)\s*$/i);
  if (count) count.value = match ? match[1] : '';
  if (unit) {
    const rawUnit = match ? match[2].toLowerCase() : 'months';
    unit.value = /^(week|wk)/.test(rawUnit) ? 'weeks' : /^(year|yr)/.test(rawUnit) ? 'years' : 'months';
  }
  openModal('modal-job-duration');
}

function applyJobDurationModal() {
  const count = document.getElementById('job-duration-count') ?.value;
  const unit = document.getElementById('job-duration-unit') ?.value || 'months';
  const num = parseInt(count, 10);
  if (!num || num < 1) {
    toast('Choose a duration or enter a number.', 'error');
    return;
  }
  const singular = unit.replace(/s$/, '');
  setJobDurationValue(`${num} ${num === 1 ? singular : unit}`);
  closeModal('modal-job-duration');
}

function setHybridDaysValue(value) {
  const input = document.getElementById('job-hybrid-days');
  const summary = document.getElementById('job-hybrid-days-summary');
  if (!input || !summary) return;
  input.value = value || '';
  summary.textContent = value || 'Pick in-office days';
}

function updateHybridDaysVisibility(clearWhenHidden = false) {
  const workTypeEl = document.getElementById('job-work-type');
  const group = document.getElementById('job-hybrid-days-group');
  const input = document.getElementById('job-hybrid-days');
  if (!workTypeEl || !group || !input) return;
  // Editing and smart paste can set the select directly; mirror that value in the cards.
  document.querySelectorAll('#job-work-options input').forEach(choice => {
    choice.checked = choice.value === workTypeEl.value;
  });
  const show = isHybridWorkType(workTypeEl.value);
  group.style.display = show ? '' : 'none';
  // Only an explicit change should discard office days; loading a job must preserve them.
  if (!show && clearWhenHidden) setHybridDaysValue('');
}

function openHybridDaysModal() {
  const current = document.getElementById('job-hybrid-days') ?.value || '';
  const checks = document.querySelectorAll('#hybrid-days-grid input[type="checkbox"]');
  const cadence = document.getElementById('hybrid-days-cadence');
  const selected = new Set();
  const dayAliases = {
    mon: 'Mon',
    monday: 'Mon',
    tue: 'Tue',
    tues: 'Tue',
    tuesday: 'Tue',
    wed: 'Wed',
    wednesday: 'Wed',
    thu: 'Thu',
    thur: 'Thu',
    thurs: 'Thu',
    thursday: 'Thu',
    fri: 'Fri',
    friday: 'Fri'
  };

  current.toLowerCase().replace(/\b(mon(?:day)?|tue(?:s|sday|day)?|wed(?:nesday)?|thu(?:r|rs|rsday|rday|day)?|fri(?:day)?)\b/g, match => {
    const day = dayAliases[match];
    if (day) selected.add(day);
    return match;
  });

  checks.forEach(check => {
    check.checked = selected.has(check.value);
  });

  if (cadence) {
    const cadenceOption = Array.from(cadence.options).find(opt => opt.value && opt.value.toLowerCase() === current.toLowerCase());
    cadence.value = selected.size ? '' : cadenceOption ? cadenceOption.value : '';
  }

  openModal('modal-hybrid-days');
}

function applyHybridDaysModal() {
  const selectedDays = Array.from(document.querySelectorAll('#hybrid-days-grid input[type="checkbox"]:checked'))
    .map(input => input.value);
  const cadence = document.getElementById('hybrid-days-cadence') ?.value || '';
  setHybridDaysValue(selectedDays.length ? selectedDays.join('/ ') : cadence);
  closeModal('modal-hybrid-days');
}

function jobCardHTML(job) {
  const urgency = deadlineUrgencyClass(job);
  const pinCls = job.pinned ? ' pinned-card' : '';
  const selectedCls = bulkSelected.has(job.id) ? ' bulk-selected' : '';
  const inOfficeDays = hybridDaysLabel(job);
  const duration = jobDurationLabel(job);
  const pinBtn = bulkSelectMode ? '' : `<button class="card-pin-btn${job.pinned ? ' pinned' : ''}" data-pin-id="${job.id}" title="${job.pinned ? 'Unpin' : 'Pin to top'}" draggable="false">${job.pinned ? '📌' : '📍'}</button>`;
  const checkOverlay = bulkSelectMode ? `<span class="bulk-check${bulkSelected.has(job.id) ? ' checked' : ''}" data-bulk-id="${job.id}">✓</span>` : '';
  return `
    <div class="job-card${urgency ? ' ' + urgency : ''}${pinCls}${selectedCls}" data-job-id="${job.id}" data-stage="${job.stage}" draggable="${bulkSelectMode ? 'false' : 'true'}">
      ${bulkSelectMode ? '' : `<button class="card-delete-btn" data-delete-id="${job.id}" title="Delete job" draggable="false">&times;</button>`}
      ${pinBtn}
      ${checkOverlay}
      <div class="job-card-role"><span class="drag-handle" title="Drag to move stage" draggable="false">&#8942;</span>${jobDepartmentBadge(job, true)} ${escHtml(job.role)}</div>
      <div class="job-card-company">${escHtml(job.company)}${job.location ? ' · ' + escHtml(job.location) : ''}</div>
      ${inOfficeDays ? `<div class="job-card-hybrid-days">In office: ${escHtml(inOfficeDays)}</div>` : ''}
      ${duration ? `<div class="job-card-duration">Duration: ${escHtml(duration)}</div>` : ''}
      <div class="job-card-footer">
        <span class="job-card-date">${job.stage === 'declined' && job.declinedAt ? '❌ ' + formatDate(job.declinedAt) : job.stage === 'ghosted' && job.ghostedAt ? 'Ghosted ' + formatDate(job.ghostedAt) : formatDate(job.dateAdded)}</span>
        ${job.jobFitScore !== null && job.jobFitScore !== undefined ? `<span class="job-fit-pill ${fitBadgeClass(job.jobFitScore)}" title="Combined score: skill fit + posting quality - red flags">Job ${job.jobFitScore}%</span>` : ''}
        ${fitRingHTML(job.fitScore)}
      </div>
    </div>`;
}

function renderBoardTimeline(jobs) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weekEnd = new Date(today);
  weekEnd.setDate(today.getDate() + ((7 - today.getDay()) % 7));
  const events = [];
  const add = (job, type, label, value, time = '') => {
    if (!value) return;
    const date = calendarDate(value);
    if (!date || !Number.isFinite(date.getTime())) return;
    events.push({
      job,
      type,
      label,
      date,
      time
    });
  };
  jobs.forEach(job => {
    const closed = ['declined', 'withdrew', 'ghosted', 'archived', 'offer'].includes(job.stage);
    if (!closed) {
      add(job, 'deadline', 'Application deadline', job.deadline);
      ['screening', 'interview'].forEach(stage => {
        const milestone = job[stage + 'Milestone'];
        if (milestone) add(job, 'interview', stage === 'screening' ? 'Screening' : 'Interview', milestone.date, milestone.time);
      });
      add(job, 'followup', 'Follow-up', job.nextFollowUp || job.followUpDate);
    }
    add(job, 'activity', job.dateApplied ? 'Application recorded' : 'Opportunity added', job.dateApplied || job.dateAdded);
  });
  events.sort((a, b) => a.date - b.date || a.time.localeCompare(b.time));
  const next = events.find(e => e.type !== 'activity' && e.date >= today);
  const filtered = events.filter(e => timelineEventFilter === 'all' || e.type === timelineEventFilter);
  const groups = [{
      title: 'Overdue',
      kind: 'overdue',
      match: e => e.type !== 'activity' && e.date < today
    },
    {
      title: 'Today',
      kind: 'today',
      match: e => e.date.getTime() === today.getTime()
    },
    {
      title: 'This Week',
      kind: 'week',
      match: e => e.date > today && e.date <= weekEnd
    },
    {
      title: 'Later',
      kind: 'later',
      match: e => e.date > weekEnd
    },
    {
      title: 'Recent Activity',
      kind: 'history',
      match: e => e.type === 'activity' && e.date < today
    },
  ];
  const labels = {
    all: 'All entries',
    deadline: 'Deadlines',
    interview: 'Interviews',
    followup: 'Follow-ups',
    activity: 'Activity'
  };
  return `<div class="board-view-heading"><div><span class="workspace-eyebrow">YOUR APPLICATION AGENDA</span><h2>Keep your next step in focus.</h2><p>Deadlines, scheduled screening and interviews, follow-ups, and recorded applications.</p></div></div>
    <div class="agenda-filters" aria-label="Timeline event filters">${Object.entries(labels).map(([key,label])=>`<button class="btn-secondary${timelineEventFilter===key?' active':''}" data-timeline-filter="${key}" aria-pressed="${timelineEventFilter===key}">${label}</button>`).join('')}</div>
    ${next ? `<div class="agenda-next"><span class="workspace-eyebrow">NEXT UP</span><button class="tl-row agenda-next-button" data-job-id="${escHtml(next.job.id)}"><strong>${next.label} · ${escHtml(next.job.role)}</strong><span>${formatDate(next.date)}${next.time?' · '+escHtml(next.time):''} · ${escHtml(next.job.company)}</span></button></div>` : `<div class="agenda-notice">No upcoming actions scheduled. Add a deadline or an interview date to a job to see it here.</div>`}
    <div class="agenda-groups">${groups.map(group=>{
      const entries = filtered.filter(group.match);
      if (!entries.length) return '';
      if (group.kind==='history') entries.reverse();
      return `<section class="agenda-group agenda-${group.kind}"><h3>${group.title}<span>${entries.length}</span></h3><div>${entries.map((entry,i)=>`<button class="tl-row agenda-entry" data-job-id="${escHtml(entry.job.id)}" style="--agenda-delay:${Math.min(i,10)*25}ms"><span class="agenda-date"><strong>${entry.date.toLocaleDateString('en-US',{day:'2-digit'})}</strong><span>${entry.date.toLocaleDateString('en-US',{month:'short',year:'numeric'})}</span></span><span class="agenda-entry-content"><span class="agenda-type">${entry.label}${entry.time?' · '+escHtml(entry.time):''}</span><strong>${jobDepartmentBadge(entry.job, true)} ${escHtml(entry.job.role)}</strong><span>${escHtml(entry.job.company)}</span></span><span class="stage-badge stage-${entry.job.stage}">${STAGE_LABELS[entry.job.stage] || escHtml(entry.job.stage)}</span><span class="agenda-arrow" aria-hidden="true">↗</span></button>`).join('')}</div></section>`;
    }).join('') || ` < div class = "agenda-notice" > No $ {
    timelineEventFilter === 'all' ? 'dated entries' : labels[timelineEventFilter].toLowerCase()
  }
  match these jobs.Adjust your filters or add dates to an opportunity. < /div>`}</div > `;
}
const MILESTONE_STAGES = ['screening', 'interview', 'offer'];

function openStageMilestoneModal(job, stage) {
  if (!MILESTONE_STAGES.includes(stage)) return;
  const existing = job[stage + 'Milestone'] || {};

  const titles = {
    screening: '📞 Log Screening Details',
    interview: '🤝 Log Interview Details',
    offer: '🎉 Log Offer Details',
  };
  const subtitles = {
    screening: `
  $ {
    escHtml(job.role)
  }
  @ $ {
    escHtml(job.company)
  }
  moved to screening— log the call details.
  `,
    interview: `
  $ {
    escHtml(job.role)
  }
  @ $ {
    escHtml(job.company)
  }
  has an interview— log the details.
  `,
    offer: `
  You received an offer from $ {
    escHtml(job.company)
  }!Log the details here.
  `,
  };

  document.getElementById('milestone-modal-title').textContent = titles[stage];
  let bodyHTML = ` < p class = "milestone-subtitle" > $ {
    subtitles[stage]
  } < /p>`;
  if (stage === 'screening' || stage === 'interview') {
    const typeOpts = stage === 'screening' ? ['Phone', 'Video', 'In-person'] : ['Phone', 'Video', 'In-person', 'Panel', 'Technical'];
    const defaultType = existing.type || (stage === 'screening' ? 'Phone' : 'Video');
    bodyHTML += `
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Date</label>
          <input type="date" class="text-input" id="milestone-date" value="${existing.date || ''}"/>
        </div>
        <div class="form-group">
          <label class="form-label">Time</label>
          <input type="time" class="text-input" id="milestone-time" value="${existing.time || ''}"/>
        </div>
      </div>
      ${stage === 'interview' ? `
      <div class="form-group">
        <label class="form-label">Round</label>
        <select class="select-input" id="milestone-round">
          <option value="">—</option>
          ${['1st Round', '2nd Round', '3rd Round', 'Final Round'].map(r =>
            `<option value="${r}"${existing.round === r ? ' selected' : ''}>${r}</option>`
          ).join('')}
        </select>
      </div>` : ''}
      <div class="form-group">
        <label class="form-label">Type</label>
        <div class="milestone-type-group">
          ${typeOpts.map(t =>
            `<label class="milestone-type-option"><input type="radio" name="milestone-type" value="${t}"${defaultType === t ? ' checked' : ''}/> ${t}</label>`
          ).join('')}
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Notes</label>
        <textarea class="text-input" id="milestone-notes" rows="2" placeholder="${stage === 'screening' ? 'Recruiter name, topics to cover…' : 'Interviewer, topics to prepare, format…'}">${escHtml(existing.notes || '')}</textarea>
      </div>
      <div class="form-group" style="margin-top:8px">
        <label class="toggle-label">
          <input type="checkbox" id="milestone-thankyou" ${existing.thankYouSent ? 'checked' : ''}/>
          Thank-you note sent
        </label>
      </div>`;
  } else {
    bodyHTML += `
      <div class="form-group">
        <label class="form-label">Salary Offered</label>
        <input type="text" class="text-input" id="milestone-salary" value="${escHtml(existing.salaryOffered || '')}" placeholder="e.g. $95,000 / year"/>
      </div>
      <div class="form-group">
        <label class="form-label">Deadline to Respond</label>
        <input type="date" class="text-input" id="milestone-deadline" value="${existing.responseDeadline || ''}"/>
      </div>
      <div class="form-group">
        <label class="form-label">Notes</label>
        <textarea class="text-input" id="milestone-notes" rows="2" placeholder="Benefits, equity, negotiation notes…">${escHtml(existing.notes || '')}</textarea>
      </div>
      <div class="form-group" style="margin-top:8px">
        <label class="toggle-label">
          <input type="checkbox" id="milestone-thankyou" ${existing.thankYouSent ? 'checked' : ''}/>
          Thank-you note sent
        </label>
      </div>`;
  }

  document.getElementById('milestone-modal-body').innerHTML = bodyHTML;

  document.getElementById('milestone-save-btn').onclick = () => {
    const milestone = {};
    if (stage === 'screening' || stage === 'interview') {
      milestone.date = (document.getElementById('milestone-date') || {}).value || '';
      milestone.time = (document.getElementById('milestone-time') || {}).value || '';
      milestone.type = (document.querySelector('input[name="milestone-type"]:checked') || {}).value || '';
      milestone.notes = (document.getElementById('milestone-notes') || {}).value.trim();
      if (stage === 'interview') milestone.round = (document.getElementById('milestone-round') || {}).value || '';
    } else {
      milestone.salaryOffered = (document.getElementById('milestone-salary') || {}).value.trim();
      milestone.responseDeadline = (document.getElementById('milestone-deadline') || {}).value || '';
      milestone.notes = (document.getElementById('milestone-notes') || {}).value.trim();
    }
    milestone.thankYouSent = !!(document.getElementById('milestone-thankyou') || {}).checked;
    job[stage + 'Milestone'] = milestone;
    save();
    closeModal('modal-milestone');
    renderView(state.activeView);
    if (state.activeJobId === job.id) openJobDetail(job.id);
    toast('Details saved.', 'success');
  };

  openModal('modal-milestone');
}

function renderMilestoneStrip(job) {
  const el = document.getElementById('detail-milestone-strip');
  if (!el) return;
  const active = MILESTONE_STAGES.filter(s => job[s + 'Milestone']);
  if (active.length === 0) {
    el.style.display = 'none';
    el.innerHTML = '';
    return;
  }

  const icons = {
    screening: '📞',
    interview: '🤝',
    offer: '🎉'
  };
  const labels = {
    screening: 'Screening',
    interview: 'Interview',
    offer: 'Offer'
  };

  el.style.display = '';
  el.innerHTML = `
    <div class="milestone-strip-title">Application Timeline</div>
    <div class="milestone-strip">
      ${active.map((s, i) => {
        const m = job[s + 'Milestone'];
        const parts = [
          m.date  ? formatDate(m.date + 'T12:00:00') : '',
          m.time  ? m.time : '',
          m.round ? m.round : '',
          m.type  ? m.type : '',
          m.salaryOffered    ? m.salaryOffered : '',
          m.responseDeadline ? 'Respond by ' + formatDate(m.responseDeadline + 'T12:00:00') : '',
        ].filter(Boolean);
        return `${i > 0 ? '<div class="milestone-connector"></div>' : ''}
        <div class="milestone-item milestone-item-${s}">
          <div class="milestone-icon">${icons[s]}</div>
          <div class="milestone-info">
            <div class="milestone-label">${labels[s]}</div>
            <div class="milestone-detail">${parts.length ? escHtml(parts.join(' · ')) : '<span style="opacity:.5">No details yet</span>'}</div>
            ${m.notes ? `<div class="milestone-notes">${escHtml(m.notes)}</div>` : ''}
            ${m.thankYouSent ? `<div class="milestone-ty-sent">✓ Thank-you sent</div>` : ''}
          </div>
          <button class="milestone-edit-btn" data-stage="${s}" title="Edit">✎</button>
        </div>`;
      }).join('')}
    </div>`;

  el.querySelectorAll('.milestone-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => openStageMilestoneModal(job, btn.dataset.stage));
  });
}


function scoreToneClass(score) {
  if (score === null || score === undefined) return '';
  if (score >= 80) return 'score-good';
  if (score >= 60) return 'score-warn';
  return 'score-bad';
}

function renderDetailRoleFitSummary(job) {
  const wrap = document.getElementById('detail-role-fit-summary');
  if (!wrap) return;
  const roleEl = document.getElementById('detail-role-profile');
  const jobFitEl = document.getElementById('detail-job-fit-score');
  const qualityEl = document.getElementById('detail-quality-score');
  const flagsEl = document.getElementById('detail-red-flags');
  const redFlags = Array.isArray(job.redFlags) ? job.redFlags : [];
  wrap.style.display = '';
  if (roleEl) roleEl.textContent = job.roleProfile || 'General';
  if (jobFitEl) {
    jobFitEl.textContent = job.jobFitScore !== null && job.jobFitScore !== undefined ? `${job.jobFitScore}%` : '—';
    jobFitEl.className = `role-fit-value ${scoreToneClass(job.jobFitScore)}`;
  }
  if (qualityEl) {
    qualityEl.textContent = job.jobQualityScore !== null && job.jobQualityScore !== undefined ? `${job.jobQualityScore}%` : '—';
    qualityEl.className = `role-fit-value ${scoreToneClass(job.jobQualityScore)}`;
  }
  if (flagsEl) {
    flagsEl.innerHTML = redFlags.length ? redFlags.map(flag => `<span class="role-red-flag">${escHtml(flag)}</span>`).join('') : '<span class="role-no-flags">No major red flags detected</span>';
  }
}

function updateDetailFitRing(job) {
  const ring = document.getElementById('fit-ring-fill');
  const label = document.getElementById('detail-fit-pct');
  if (!ring || !label) return;

  const pct = job.fitScore !== null && job.fitScore !== undefined ? job.fitScore : null;
  const circumference = 326.7;
  label.textContent = pct !== null ? `${pct}%` : '—';
  if (pct !== null) {
    ring.style.strokeDashoffset = circumference - (pct / 100) * circumference;
    ring.style.stroke = pct >= 70 ? 'var(--green)' : pct >= 40 ? 'var(--yellow)' : 'var(--red)';
  } else {
    ring.style.strokeDashoffset = circumference;
  }
}

function refreshJobFitAfterSkillEdit(job) {
  if (typeof calculateJobFitScore === 'function') {
    if (typeof calculateRoleWeightedSkillScore === 'function') {
      job.fitScore = calculateRoleWeightedSkillScore(job.matched || [], job.missing || [], job.roleProfile, job.requirements || []);
    }
    job.jobFitScore = calculateJobFitScore(job.fitScore, job.jobQualityScore, job.redFlags || []);
  }
  updateDetailFitRing(job);
  renderDetailRoleFitSummary(job);
}
/* ══════════════════════════════════════════════════════════
   JOB DETAIL MODAL
   ══════════════════════════════════════════════════════════ */
const JOB_DETAIL_TABS = ['details', 'history', 'requirements'];

/* Update selected state, keyboard focus, panel visibility, and optional height transitions together. */
function selectJobDetailTab(name, focus = false) {
  if (!JOB_DETAIL_TABS.includes(name)) return;
  const modal = document.getElementById('modal-detail');
  const body = modal.querySelector('.detail-body');
  const right = modal.querySelector('.detail-right');
  const changed = document.getElementById(`detail-tab-${name}`).getAttribute('aria-selected') !== 'true';
  const animate = changed && modal.getAttribute('aria-hidden') === 'false' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Cancel unfinished transitions before measuring so rapid switches stay responsive.
  [body, right].forEach(element => element.getAnimations().forEach(animation => animation.cancel()));
  const previousHeight = body.getBoundingClientRect().height;
  modal.classList.toggle('showing-history', name === 'history');
  modal.classList.toggle('showing-requirements', name === 'requirements');
  JOB_DETAIL_TABS.forEach(tabName => {
    const selected = tabName === name;
    const tab = document.getElementById(`detail-tab-${tabName}`);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(`detail-panel-${tabName}`).hidden = !selected;
    if (selected && focus) tab.focus();
  });
  if (animate) {
    const options = {
      duration: 220,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
    };
    const nextHeight = body.getBoundingClientRect().height;
    if (previousHeight !== nextHeight) {
      body.animate([{
          height: `${previousHeight}px`,
          overflow: 'hidden'
        },
        {
          height: `${nextHeight}px`,
          overflow: 'hidden'
        }
      ], options);
    }
    right.animate([{
      opacity: 0,
      transform: 'translateY(5px)'
    }, {
      opacity: 1,
      transform: 'translateY(0)'
    }], options);
  }
}

/* Display recorded transitions and elapsed stage time; unknown legacy start dates stay unknown. */
function renderStageHistory(job) {
  const container = document.getElementById('detail-stage-history');
  if (!container) return;
  const entries = job.stageHistory || [];
  const started = currentStageStartedAt(job);
  const now = Date.now();
  const duration = (from, to) => {
    const days = Math.max(0, Math.floor((to - Date.parse(from)) / 86400000));
    return days === 0 ? 'Less than a day' : `${days} day${days === 1 ? '' : 's'}`;
  };
  const currentLabel = escHtml(STAGE_LABELS[job.stage]);
  const indicator = document.getElementById('detail-stage-age');
  if (indicator) indicator.textContent = started ? `${duration(started, now)} here` : 'Start unknown';
  container.innerHTML = `<div class="stage-history-summary"><span class="stage-history-eyebrow">Current stage</span><strong>${currentLabel}</strong><span>${started ? `${duration(started, now)} here` : 'Start date unknown'}</span></div><p class="stage-history-note">Newest first · Dates reflect recorded stage changes.</p><ol class="stage-history-list">${entries.map((entry, index) => {
    const previous = entries[index - 1];
    const next = entries[index + 1];
    const isCurrent = index === entries.length - 1 && entry.stage === job.stage;
    const label = entry.observed ? `${STAGE_LABELS[entry.stage]} — start unknown` : previous ? `${STAGE_LABELS[previous.stage]} → ${STAGE_LABELS[entry.stage]}` : `Tracking started in ${STAGE_LABELS[entry.stage]}`;
    const timeInStage = entry.observed ? 'Time in stage unknown' : `${duration(entry.at, next ? Date.parse(next.at) : now)}${isCurrent ? ' here so far' : ` in ${STAGE_LABELS[entry.stage]}`}`;
    const date = new Date(entry.at);
    return `<li data-stage="${escHtml(entry.stage)}"${isCurrent ? ' class="is-current"' : ''}><div class="stage-history-entry-heading"><strong>${escHtml(label)}</strong>${isCurrent ? '<span class="stage-history-current">Current</span>' : ''}</div><time datetime="${escHtml(entry.at)}" title="${escHtml(date.toLocaleString())}">${entry.observed ? 'First tracked ' : ''}${escHtml(date.toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'}))}</time><span class="stage-history-duration">${escHtml(timeInStage)}</span></li>`;
  }).reverse().join('')}</ol>`;
}

/* Populate the shared detail modal afresh for the selected job, including navigation and analysis panels. */
function renderDetailLocations(locations) {
  if (!locations.length) return '<li class="detail-location-empty">Location not specified</li>';
  const primary = `<li class="detail-location-item"><span class="detail-location-name">${escHtml(locations[0])}</span><span class="detail-location-primary">Primary</span></li>`;
  if (locations.length === 1) return primary;
  const count = locations.length - 1;
  return `${primary}<li class="detail-location-more"><details class="detail-location-disclosure"><summary><span>+${count} more ${count === 1 ? 'location' : 'locations'}</span><span class="detail-location-chevron" aria-hidden="true">⌄</span></summary><ul class="detail-location-options" tabindex="0" aria-label="Additional locations">${locations.slice(1).map(location => `<li class="detail-location-item"><span class="detail-location-name">${escHtml(location)}</span></li>`).join('')}</ul></details></li>`;
}

function openJobDetail(id, navigationIds = []) {
  const job = state.jobs.find(j => j.id === id);
  if (!job) return;
  document.getElementById('detail-calendar-nav')?.remove();
  const ids = [...new Set(navigationIds)].filter(jobId => state.jobs.some(item => item.id === jobId));
  const index = ids.indexOf(id);
  if (ids.length > 1 && index !== -1) {
    const nav = document.createElement('div');
    nav.id = 'detail-calendar-nav';
    nav.className = 'cal-popup-nav';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Browse jobs in this list');
    nav.addEventListener('click', event => event.stopPropagation());
    nav.innerHTML = `<button type="button" class="cal-nav-btn" aria-label="Previous job" aria-keyshortcuts="ArrowLeft" title="Previous job (Left arrow)" ${index === 0 ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg></button><span aria-live="polite">${index + 1} / ${ids.length}</span><button type="button" class="cal-nav-btn" aria-label="Next job" aria-keyshortcuts="ArrowRight" title="Next job (Right arrow)" ${index === ids.length - 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6"/></svg></button>`;
    const buttons = nav.querySelectorAll('button');
    const move = delta => {
      if (!ids[index + delta]) return;
      openJobDetail(ids[index + delta], ids);
      const preferred = document.querySelector(`#detail-calendar-nav button:${delta < 0 ? 'first' : 'last'}-child`);
      (preferred.disabled ? document.querySelector('#detail-calendar-nav button:not(:disabled)') : preferred)?.focus();
    };
    buttons[0].onclick = () => move(-1);
    buttons[1].onclick = () => move(1);
    document.getElementById('modal-detail').append(nav);
  }
  document.getElementById('modal-detail').onkeydown = event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    if (event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="tab"], [role="slider"]')) return;
    const overlays = [...document.querySelectorAll('.modal-overlay.open')];
    if (overlays.some(overlay => overlay.id !== 'modal-detail')) return;
    const button = document.querySelector(`#detail-calendar-nav button:${event.key === 'ArrowLeft' ? 'first' : 'last'}-child`);
    if (!button || button.disabled) return;
    event.preventDefault();
    button.click();
  };
  state.activeJobId = id;
  renderApplicationEmailSummary(job);
  selectJobDetailTab('details');
  JOB_DETAIL_TABS.forEach((name, index) => {
    const tab = document.getElementById(`detail-tab-${name}`);
    tab.onclick = () => selectJobDetailTab(name);
    tab.onkeydown = event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? JOB_DETAIL_TABS[0] : event.key === 'End' ? JOB_DETAIL_TABS.at(-1) :
        JOB_DETAIL_TABS[(index + (event.key === 'ArrowRight' ? 1 : JOB_DETAIL_TABS.length - 1)) % JOB_DETAIL_TABS.length];
      selectJobDetailTab(next, true);
    };
  });
  document.getElementById('detail-view-history').onclick = () => selectJobDetailTab('history', true);

  if (typeof analyzeJobForRole === 'function' && (job.parserVersion !== JOB_PARSER_VERSION || job.jobQualityScore === undefined || job.jobFitScore === undefined || !Array.isArray(job.redFlags) || !job.roleProfile)) {
    const analysis = analyzeJobForRole(job);
    Object.assign(job, {
      fitScore: analysis.score,
      matched: analysis.matched,
      requirements: analysis.requirements,
      parserVersion: analysis.parserVersion,
      experience: analysis.experience,
      missing: analysis.missing,
      roleProfile: analysis.roleProfile,
      jobQualityScore: analysis.jobQualityScore,
      jobFitScore: analysis.jobFitScore,
      redFlags: analysis.redFlags,
    });
    save();
  }
  document.getElementById('detail-title').textContent = `${job.role} @ ${job.company}`;
  document.getElementById('detail-department-badge').innerHTML = jobDepartmentBadge(job);
  document.getElementById('detail-meta').textContent = formatDate(job.dateAdded);
  const locations = getJobLocations(job);
  document.getElementById('detail-locations').innerHTML = renderDetailLocations(locations);
  renderStageHistory(job);

  // Salary
  const salaryRow = document.getElementById('detail-salary-row');
  if (job.salary) {
    document.getElementById('detail-salary').textContent = formatSalary(job.salary);
    salaryRow.style.display = '';
  } else {
    salaryRow.style.display = 'none';
  }

  // Date posted
  const datePostedRow = document.getElementById('detail-date-posted-row');
  if (job.datePosted) {
    document.getElementById('detail-date-posted').textContent = `${job.datePostedApproximate ? 'On or before ' : ''}${formatDate(job.datePosted + 'T12:00:00')}${job.datePostedApproximate ? ' (posting age was approximate)' : ''}`;
    datePostedRow.style.display = '';
  } else {
    datePostedRow.style.display = 'none';
  }

  // Date applied
  document.getElementById('detail-source').textContent = job.source || '';
  document.getElementById('detail-source-row').style.display = job.source ? '' : 'none';
  const dateAppliedRow = document.getElementById('detail-date-applied-row');
  if (job.dateApplied) {
    document.getElementById('detail-date-applied').textContent = formatDate(job.dateApplied + 'T12:00:00');
    dateAppliedRow.style.display = '';
  } else {
    dateAppliedRow.style.display = 'none';
  }

  // Deadline
  const deadlineRow = document.getElementById('detail-deadline-row');
  if (deadlineRow) {
    if (job.deadline) {
      document.getElementById('detail-deadline').textContent = formatDate(job.deadline + 'T12:00:00');
      deadlineRow.style.display = '';
    } else {
      deadlineRow.style.display = 'none';
    }
  }

  const hybridDaysRow = document.getElementById('detail-hybrid-days-row');
  if (hybridDaysRow) {
    const inOfficeDays = hybridDaysLabel(job);
    if (inOfficeDays) {
      document.getElementById('detail-hybrid-days').textContent = inOfficeDays;
      hybridDaysRow.style.display = '';
    } else {
      hybridDaysRow.style.display = 'none';
    }
  }


  const durationRow = document.getElementById('detail-duration-row');
  if (durationRow) {
    const duration = jobDurationLabel(job);
    if (duration) {
      document.getElementById('detail-duration').textContent = duration;
      durationRow.style.display = '';
    } else {
      durationRow.style.display = 'none';
    }
  }

  // Date declined / ghosted
  const dateDeclinedRow = document.getElementById('detail-date-declined-row');
  const statusDate = job.stage === 'ghosted' ? job.ghostedAt : job.declinedAt;
  if (statusDate) {
    const statusLabel = document.getElementById('detail-date-declined-label');
    if (statusLabel) statusLabel.textContent = job.stage === 'ghosted' ? 'Ghosted On' : 'Not Selected On';
    document.getElementById('detail-date-declined').textContent = formatDate(statusDate);
    dateDeclinedRow.style.display = '';
  } else {
    dateDeclinedRow.style.display = 'none';
  }

  // Benefits
  const benefitsRow = document.getElementById('detail-benefits-row');
  if (job.benefits) {
    const chips = parseBenefits(job.benefits);
    const el = document.getElementById('detail-benefits');
    const openBenefitsModal = () => {
      document.getElementById('benefits-modal-chips').innerHTML =
        chips.length ? chips.map(b => `<span class="benefit-chip">${escHtml(b)}</span>`).join('') : '';
      document.getElementById('benefits-modal-raw').textContent = job.benefits;
      const raw = document.getElementById('benefits-modal-raw');
      for (const url of findBenefitsPageLinks(job.benefits.replace(/^Source:/gm, 'Benefits source:'))) {
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = url;
        raw.appendChild(document.createElement('br'));
        raw.appendChild(link);
      }
      openModal('modal-benefits');
    };
    if (chips.length) {
      el.innerHTML = chips.map(b => `<span class="benefit-chip benefit-chip--clickable" title="Click to see full benefits">${escHtml(b)}</span>`).join('') +
        `<button class="benefit-view-all">View all ↗</button>`;
    } else {
      el.innerHTML = `<button class="benefit-view-all">View benefits ↗</button>`;
    }
    el.querySelectorAll('.benefit-chip--clickable, .benefit-view-all').forEach(btn => {
      btn.addEventListener('click', openBenefitsModal);
    });
    benefitsRow.style.display = '';
  } else {
    document.getElementById('detail-benefits').textContent = 'Benefits not listed';
    benefitsRow.style.display = '';
  }

  // Department
  const departmentRow = document.getElementById('detail-department-row');
  if (job.department) {
    const deptEl = document.getElementById('detail-department');
    deptEl.textContent = job.department;
    const existingTag = deptEl.querySelector('.inferred-tag');
    if (existingTag) existingTag.remove();
    if (job.departmentInferred) {
      const tag = document.createElement('span');
      tag.className = 'inferred-tag';
      tag.title = 'Auto-filled from job title / description — you can edit this';
      tag.textContent = '✦ Auto-filled';
      deptEl.appendChild(tag);
    }
    departmentRow.style.display = '';
  } else {
    departmentRow.style.display = 'none';
  }

  // Seniority badge
  const seniorityBadge = document.getElementById('detail-seniority');
  if (job.seniority) {
    seniorityBadge.textContent = job.seniority;
    seniorityBadge.style.display = '';
  } else {
    seniorityBadge.style.display = 'none';
  }

  // Job type badge
  const jobTypeBadge = document.getElementById('detail-job-type');
  if (job.jobType) {
    jobTypeBadge.textContent = job.jobType;
    jobTypeBadge.style.display = '';
  } else {
    jobTypeBadge.style.display = 'none';
  }

  // Work type badge
  const workTypeBadge = document.getElementById('detail-work-type');
  if (job.workType) {
    workTypeBadge.textContent = job.workType;
    if (job.workTypeInferred) {
      const tag = document.createElement('span');
      tag.className = 'inferred-tag';
      tag.title = 'Auto-filled from job description — you can edit this';
      tag.textContent = '✦ Auto-filled';
      workTypeBadge.appendChild(tag);
    }
    workTypeBadge.style.display = '';
  } else {
    workTypeBadge.style.display = 'none';
  }

  // URL link
  const urlEl = document.getElementById('detail-url');
  if (job.url) {
    urlEl.href = job.url;
    urlEl.style.display = '';
  } else {
    urlEl.style.display = 'none';
  }

  // Fit ring
  const score = job.fitScore;
  const pct = score !== null && score !== undefined ? score : null;
  document.getElementById('detail-fit-pct').textContent = pct !== null ? `${pct}%` : '—';

  const ring = document.getElementById('fit-ring-fill');
  const circumference = 326.7;
  if (pct !== null) {
    const offset = circumference - (pct / 100) * circumference;
    ring.style.strokeDashoffset = offset;
    ring.style.stroke = pct >= 70 ? 'var(--green)' : pct >= 40 ? 'var(--yellow)' : 'var(--red)';
  } else {
    ring.style.strokeDashoffset = circumference;
  }

  renderDetailRoleFitSummary(job);

  // Matched / missing — with dismiss buttons to remove false positives
  const parsedRequirements = parseJobRequirements(job.description || '', job.excludedSkills || []);
  job.requirements = parsedRequirements.requirements;
  job.experience = parsedRequirements.experience;
  const review = document.getElementById('detail-parsing-review');
  const renderParsingReview = () => {
    const parsed = parseJobRequirements(job.description || '', job.excludedSkills || []);
    const counts = priority => parsed.requirements.filter(r => r.priority === priority).length;
    const matched = new Set((job.matched || []).map(canonicalSkill));
    const source = evidence => `<details class="requirement-source"><summary>View source</summary><blockquote>${escHtml(evidence)}</blockquote></details>`;
    const groups = [
      ['required', 'Required'],
      ['preferred', 'Preferred'],
      ['unspecified', 'Other mentions']
    ];
    const skillGroups = groups.map(([priority, label]) => {
      const items = parsed.requirements.filter(r => r.priority === priority).sort((a, b) => Number(matched.has(a.skill)) - Number(matched.has(b.skill)) || a.skill.localeCompare(b.skill));
      if (!items.length) return '';
      return `<section><h4 class="requirements-section-title">${label} <span class="requirement-priority ${priority}">${items.length}</span></h4><div class="requirements-list">${items.map(r => {
        const alternatives = (r.alternatives || []).filter(skill => parsed.requirements.some(item => item.skill === skill));
        const covered = matched.has(r.skill) || alternatives.some(skill => matched.has(skill));
        return `<article class="requirement-card requirement-row"><div class="requirement-card-heading"><strong>${escHtml(normalizeSkillName(r.skill))}</strong><span class="requirement-match ${covered ? 'covered' : ''}">${matched.has(r.skill) ? 'In your profile' : covered ? 'Alternative covered' : 'Not in your profile'}</span></div>${alternatives.length > 1 ? `<p class="requirement-alternative">One of: ${escHtml(alternatives.map(normalizeSkillName).join(' or '))}</p>` : ''}<div class="requirement-row-actions">${source(r.evidence)}<button type="button" class="detail-history-link" data-dismiss-requirement="${escHtml(r.skill)}" aria-label="Dismiss ${escHtml(normalizeSkillName(r.skill))}">Dismiss</button></div></article>`;
      }).join('')}</div></section>`;
    }).join('');
    review.innerHTML = `<header class="requirements-header"><span class="requirements-eyebrow">POSTING BREAKDOWN</span>
      <h3>Requirements at a glance</h3><p>Compare skills with your profile. Expand a row to check the original wording. Required skills carry more weight than preferred skills.</p></header>
      <div class="requirements-stats"><span><strong>${counts('required')}</strong> Required</span><span><strong>${counts('preferred')}</strong> Preferred</span><span><strong>${counts('unspecified')}</strong> Other mentions</span></div>
      ${skillGroups || '<p class="requirements-empty">No skill requirements detected. Add or edit the job description to analyze it.</p>'}
      <h4 class="requirements-section-title">Experience</h4><p class="requirements-note">Experience is shown for review and does not change your score.</p>
      <div class="requirements-list">${parsed.experience.map(r => `<article class="requirement-card requirement-row"><div class="requirement-card-heading"><strong>${r.minimum}${r.maximum !== null ? '–' + r.maximum : '+'} years · ${escHtml(r.skills.map(normalizeSkillName).join(', ') || 'Overall experience')}</strong><span class="requirement-priority ${r.priority}">${r.priority === 'unspecified' ? 'Mentioned' : escHtml(r.priority)}</span></div>${source(r.evidence)}</article>`).join('') || '<p class="requirements-empty">No experience duration detected.</p>'}</div>
      ${(job.excludedSkills || []).length ? '<details class="requirements-dismissed-section"><summary>Dismissed skills</summary><div class="requirements-dismissed">' + job.excludedSkills.map(s => `<button type="button" class="btn-secondary" data-restore-skill="${escHtml(s)}">Restore ${escHtml(normalizeSkillName(s))}</button>`).join(' ') + '</div>' : ''}`;
    review.querySelectorAll('[data-dismiss-requirement]').forEach(button => button.addEventListener('click', () => {
      const skill = button.dataset.dismissRequirement;
      const badge = [...document.querySelectorAll('#detail-matched .skill-badge-dismiss, #detail-missing .skill-badge-dismiss')].find(button => button.dataset.skill === skill);
      if (badge) badge.click();
      else {
        job.excludedSkills = [...new Set([...(job.excludedSkills || []), skill])];
        save();
        renderParsingReview();
      }
      review.querySelector('[data-dismiss-requirement], [data-restore-skill]') ?.focus();
    }));
    review.querySelectorAll('[data-restore-skill]').forEach(button => button.addEventListener('click', () => {
      job.excludedSkills = job.excludedSkills.filter(s => s !== button.dataset.restoreSkill);
      const analysis = analyzeJobForRole(job);
      Object.assign(job, analysis, {
        fitScore: analysis.score
      });
      save();
      renderSkillBadges('detail-matched', job.matched, 'matched', 'green');
      renderSkillBadges('detail-missing', job.missing, 'missing', 'red');
      refreshJobFitAfterSkillEdit(job);
      renderParsingReview();
      document.getElementById('detail-desc').innerHTML = formatJobDescription(job.description, job.matched, job.missing);
      review.querySelector('[data-restore-skill], [data-dismiss-requirement]') ?.focus();
    }));
  };
  renderParsingReview();

  renderApplicationHelper(job);

  function renderSkillBadges(listId, arr, field, colorClass) {
    const el = document.getElementById(listId);
    const skillTotal = (job.matched || []).length + (job.missing || []).length;
    for (const [id, skills] of [
        ['detail-matched-count', job.matched || []],
        ['detail-missing-count', job.missing || []],
        ['detail-fit-matched-count', job.matched || []],
        ['detail-fit-gap-count', job.missing || []]
      ]) {
      const count = document.getElementById(id);
      if (count) count.textContent = skills.length;
    }
    document.getElementById('detail-fit-coverage').textContent = skillTotal ? `${(job.matched || []).length} of ${skillTotal} skills` : 'No skills detected';
    document.querySelector('#modal-detail .fit-ring-wrapper').setAttribute('aria-label', job.fitScore == null ? 'Skill fit score unavailable' : `Skill fit ${job.fitScore} percent. ${(job.matched || []).length} of ${skillTotal} skills matched.`);
    if (!arr.length) {
      el.innerHTML = field === 'matched' ?
        '<p class="skill-review-empty">No profile matches detected yet. Review your skills and the job description.</p>' :
        `<p class="skill-review-empty">${skillTotal ? 'No skill gaps detected in this analysis.' : 'Add a job description to detect skill requirements.'}</p>`;
      return;
    }
    el.innerHTML = arr.map(s => {
      const requirement = (job.requirements || []).find(r => r.skill === s);
      const name = typeof normalizeSkillName === 'function' ? normalizeSkillName(s) : s;
      const priority = requirement ?.priority;
      return `<div class="skill-badge ${colorClass} skill-review-row">
        <span class="skill-review-status" aria-hidden="true">${field === 'matched' ? '✓' : '↗'}</span>
        <span class="skill-review-copy" title="${escHtml(requirement?.evidence || '')}"><span class="skill-review-name">${escHtml(name)}</span>${['required', 'preferred'].includes(priority) ? `<span class="skill-review-priority ${priority}">${priority === 'required' ? 'Required' : 'Preferred'}</span>` : ''}</span>
        <span class="skill-review-actions">
        ${field === 'missing' ? `<button type="button" class="skill-badge-add" data-skill="${escHtml(s)}" title="Add to My Skills" aria-label="Add ${escHtml(name)} to My Skills">+</button>` : ''}
        ${field === 'matched' ? `<button type="button" class="skill-badge-remove" data-skill="${escHtml(s)}" title="Move to Skill Gaps" aria-label="Move ${escHtml(name)} to Skill Gaps">−</button>` : ''}
        <button type="button" class="skill-badge-dismiss" data-skill="${escHtml(s)}" title="Dismiss for this job" aria-label="Dismiss ${escHtml(name)} for this job">×</button>
        </span>
      </div>`;
    }).join('');
    el.querySelectorAll('.skill-badge-add').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const skill = btn.dataset.skill;
        const normalized = typeof normalizeSkillName === 'function' ? normalizeSkillName(skill) : skill;
        if (!state.profile.skills.some(s => s.name.toLowerCase() === normalized.toLowerCase())) {
          state.profile.skills.push({
            name: normalized,
            level: 'Beginner'
          });
          save();
        }
        // Move from missing → matched
        job.missing = job.missing.filter(x => x !== skill);
        job.matched = [...(job.matched || []), skill];
        const total = (job.matched || []).length + (job.missing || []).length;
        job.fitScore = total === 0 ? null : Math.round(((job.matched || []).length / total) * 100);
        refreshJobFitAfterSkillEdit(job);
        save();
        renderSkillBadges('detail-matched', job.matched || [], 'matched', 'green');
        renderSkillBadges('detail-missing', job.missing || [], 'missing', 'red');
        toast(`"${normalized}" added to your skills`, 'success');
      });
    });
    el.querySelectorAll('.skill-badge-remove').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const skill = btn.dataset.skill;
        job.matched = job.matched.filter(x => x !== skill);
        job.missing = [...(job.missing || []), skill];
        const total = (job.matched || []).length + (job.missing || []).length;
        job.fitScore = total === 0 ? null : Math.round(((job.matched || []).length / total) * 100);
        refreshJobFitAfterSkillEdit(job);
        save();
        renderSkillBadges('detail-matched', job.matched || [], 'matched', 'green');
        renderSkillBadges('detail-missing', job.missing || [], 'missing', 'red');
        toast(`"${skill}" moved to skill gaps`, 'info');
      });
    });
    el.querySelectorAll('.skill-badge-dismiss').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const skill = btn.dataset.skill;
        job[field] = job[field].filter(x => x !== skill);
        job.excludedSkills = [...new Set([...(job.excludedSkills || []), canonicalSkill(skill)])];
        renderParsingReview();
        // Recalculate fit score
        const total = (job.matched || []).length + (job.missing || []).length;
        job.fitScore = total === 0 ? null : Math.round(((job.matched || []).length / total) * 100);
        refreshJobFitAfterSkillEdit(job);
        save();
        renderSkillBadges(listId, job[field], field, colorClass);
        // Refresh description highlights and fit ring
        const descEl = document.getElementById('detail-desc');
        const legendEl = document.getElementById('detail-desc-legend');
        if (job.description && (job.matched || []).length + (job.missing || []).length > 0) {
          descEl.innerHTML = formatJobDescription(job.description, job.matched || [], job.missing || []);
          if (legendEl) legendEl.style.display = '';
        } else {
          descEl.innerHTML = formatJobDescription(job.description);
          if (legendEl) legendEl.style.display = 'none';
        }
        // Refresh fit ring
        const ring = document.getElementById('fit-ring-fill');
        const label = document.getElementById('detail-fit-pct');
        const circumference = 326.7;
        if (job.fitScore !== null && job.fitScore !== undefined) {
          const offset = circumference - (job.fitScore / 100) * circumference;
          ring.style.strokeDashoffset = offset;
          ring.style.stroke = job.fitScore >= 70 ? 'var(--green)' : job.fitScore >= 40 ? 'var(--accent)' : 'var(--red)';
          label.textContent = job.fitScore + '%';
        } else {
          ring.style.strokeDashoffset = circumference;
          label.textContent = '—';
        }
      });
    });
  }
  renderSkillBadges('detail-matched', job.matched || [], 'matched', 'green');
  renderSkillBadges('detail-missing', job.missing || [], 'missing', 'red');

  // Milestone strip
  renderMilestoneStrip(job);

  // Stage badge
  const stageBadge = document.getElementById('detail-stage-badge');
  stageBadge.textContent = STAGE_LABELS[job.stage];
  stageBadge.className = `stage-badge stage-${job.stage}`;

  // Description with keyword highlighting
  document.getElementById('detail-copy-description').onclick = () => copyApplicationText(job.description || '', 'Job description');
  const descEl = document.getElementById('detail-desc');
  const legendEl = document.getElementById('detail-desc-legend');
  if (job.description && (job.matched || []).length + (job.missing || []).length > 0) {
    descEl.innerHTML = formatJobDescription(job.description, job.matched || [], job.missing || []);
    if (legendEl) legendEl.style.display = '';
  } else {
    descEl.innerHTML = formatJobDescription(job.description);
    if (legendEl) legendEl.style.display = 'none';
  }

  // Company Notes
  document.getElementById('detail-company-notes').value = job.companyNotes || '';

  // Notes
  document.getElementById('detail-notes').value = job.notes || '';

  // Stage select
  const stageSelect = document.getElementById('detail-stage-select');
  stageSelect.innerHTML = STAGES.map(s => `<option value="${s}" ${s===job.stage?'selected':''}>${STAGE_LABELS[s]}</option>`).join('');

  // Back button — only shown when opened from a calendar day click
  const backBtn = document.getElementById('detail-back-btn');
  if (dayModalContext) {
    backBtn.style.display = '';
    backBtn.onclick = () => {
      const ctx = dayModalContext;
      dayModalContext = null;
      closeModal('modal-detail');
      openDayModal(ctx.label, ctx.ids);
    };
  } else {
    backBtn.style.display = 'none';
    backBtn.onclick = null;
  }

  // Linked contacts
  renderDetailLinkedContacts(job);

  openModal('modal-detail');
  if (ids.length > 1 && index !== -1) {
    const modal = document.querySelector('#modal-detail .modal');
    modal.setAttribute('tabindex', '-1');
    modal.focus({preventScroll: true});
  }
}

function renderDetailLinkedContacts(job) {
  const el = document.getElementById('detail-linked-contacts');
  if (!el) return;
  const contacts = (state.contacts || []).filter(c => c.jobId === job.id);
  if (contacts.length === 0) {
    el.innerHTML = '';
    el.style.display = 'none';
    return;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const typeLabels = {
    Recruiter: 'Recruiter',
    HM: 'Hiring Mgr',
    Referral: 'Referral',
    Other: 'Other'
  };
  const typeCls = {
    Recruiter: 'type-recruiter',
    HM: 'type-hm',
    Referral: 'type-referral',
    Other: 'type-other'
  };
  el.style.display = '';
  el.innerHTML = `
    <div class="detail-desc-label">Linked Contacts</div>
    <div class="detail-contacts-list">
      ${contacts.map(c => {
        const isOverdue = c.nextFollowUp && new Date(c.nextFollowUp + 'T00:00:00') <= today;
        const lbl = typeLabels[c.type] || c.type;
        const cls = typeCls[c.type] || 'type-other';
        return `<div class="detail-contact-row">
          <div class="detail-contact-info">
            <span class="detail-contact-name">${escHtml(c.name)}</span>
            ${c.role || c.company ? `<span class="detail-contact-meta">${escHtml([c.role, c.company].filter(Boolean).join(' · '))}</span>` : ''}
          </div>
          <div class="detail-contact-badges">
            <span class="contact-type-badge ${cls}">${lbl}</span>
            ${c.nextFollowUp ? `<span style="font-size:11px;color:${isOverdue ? 'var(--red)' : 'var(--text-muted)'}">${isOverdue ? '⚠ ' : ''}${formatDate(c.nextFollowUp)}</span>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>`;
}

/* ══════════════════════════════════════════════════════════
   SMART PASTE PARSER
   ══════════════════════════════════════════════════════════ */
/* Extract candidate values from posting text; smart-paste review decides which suggestions to apply. */
function parseJobListing(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const result = {};

  // Role / Title
  const titleMatch = text.match(/(?:job\s*title|position|role|title)\s*[:\-]\s*(.+)/i);
  if (titleMatch) {
    result.role = titleMatch[1].trim().split('\n')[0];
  } else if (lines[0] && lines[0].length < 90) {
    result.role = lines[0];
  }

  // Company
  const companyMatch = text.match(/(?:company|employer|organization|hiring\s*(?:company|team))\s*[:\-]\s*(.+)/i) ||
    text.match(/(?:^|\n)(?:about|join)\s+([A-Z][a-zA-Z0-9\s&.,'-]{2,40}?)(?:\n|,|\.|$)/m);
  if (companyMatch) result.company = companyMatch[1].trim().split('\n')[0];

  // Location
  const locationMatch = text.match(/(?:location|office|based\s*in|where\s*you.{0,10}work)\s*[:\-]\s*(.+)/i);
  if (locationMatch) {
    result.location = locationMatch[1].trim().split('\n')[0];
  } else {
    // city, ST pattern
    const cityMatch = text.match(/\b([A-Z][a-zA-Z\s]+,\s*[A-Z]{2})\b/);
    if (cityMatch) result.location = cityMatch[1];
  }

  // Salary
  const extractedSalary = extractSalaryFromPosting(text);
  if (extractedSalary) result.salary = extractedSalary;

  // Work Type
  if (/\b(fully\s+remote|100%\s+remote|work\s+from\s+home|wfh)\b/i.test(text)) result.workType = 'Remote';
  else if (/\bhybrid\b/i.test(text)) result.workType = 'Hybrid';
  else if (/\b(on[\s-]?site|in[\s-]?office|in[\s-]?person)\b/i.test(text)) result.workType = 'On-site';
  else if (/\bremote\b/i.test(text)) result.workType = 'Remote';

  if (result.workType && isHybridWorkType(result.workType)) {
    const daysMatch =
      text.match(/\b(?:in[\s-]?office|office|onsite|on[\s-]?site|come\s+in)\s*(?:days?|schedule)?\s*[:\-]\s*([^\n.]+)/i) ||
      text.match(/\b(?:hybrid|in[\s-]?office|onsite|on[\s-]?site).{0,45}?((?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?)(?:\s*(?:,|\/|&|and|-|to)\s*(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?))*)/i) ||
      text.match(/\b(\d+\s+(?:days?|x)\s*(?:\/|per)?\s*week)\b/i);
    if (daysMatch) result.hybridDays = daysMatch[1].trim();
  }

  // Job Type
  if (/\b(?:contract|temp)[\s-]+to[\s-]+(?:hire|perm(?:anent)?)\b|\bC2H\b/i.test(text)) result.jobType = 'Contract-to-hire';
  else if (/\bfull[\s-]?time\b/i.test(text)) result.jobType = 'Full-time';
  else if (/\bpart[\s-]?time\b/i.test(text)) result.jobType = 'Part-time';
  else if (/\bcontract\b/i.test(text)) result.jobType = 'Contract';
  else if (/\bfreelance\b/i.test(text)) result.jobType = 'Freelance';
  else if (/\b(?:temporary|temp)\b/i.test(text)) result.jobType = 'Temporary';
  else if (/\binternship\b/i.test(text)) result.jobType = 'Internship';

  if (isDurationJobType(result.jobType)) {
    const durationMatch =
      text.match(/\b(?:contract|assignment|engagement|duration|term|temporary|temp)\s*(?:length|duration|term)?\s*[:\-]?\s*((?:\d+\s*(?:week|weeks|wk|wks|month|months|mo|mos|year|years|yr|yrs)|through\s+[A-Za-z]+(?:\s+\d{4})?|until\s+[A-Za-z]+(?:\s+\d{4})?)[^\n.]*)/i) ||
      text.match(/\b(\d+\s*(?:week|weeks|wk|wks|month|months|mo|mos|year|years|yr|yrs)\s+(?:contract|assignment|engagement|temporary|temp)\b)/i);
    if (durationMatch) result.duration = durationMatch[1].trim();
  }

  // Seniority
  if (/\b(staff|principal)\b/i.test(text)) result.seniority = 'Staff';
  else if (/\blead\b/i.test(text)) result.seniority = 'Lead';
  else if (/\bsenior\b/i.test(text)) result.seniority = 'Senior';
  else if (/\b(mid[\s-]?level)\b/i.test(text)) result.seniority = 'Mid-Level';
  else if (/\bjunior\b/i.test(text)) result.seniority = 'Junior';
  else if (/\bentry[\s-]?level\b/i.test(text)) result.seniority = 'Entry Level';
  else if (/\bintern\b/i.test(text)) result.seniority = 'Internship';

  // ── Clean description ──────────────────────────────────
  // Strategy 1: find a named body header and keep everything from there
  const BODY_HEADER = /^(?:about\s+(?:the\s+)?(?:role|job|position|company|us|this\s+role|you)|job\s+(?:description|summary|overview|details)|(?:role|position)\s+(?:overview|summary|description)|overview|summary|the\s+role|what\s+you.{0,15}(?:do|work|build|own)|what\s+we.{0,10}(?:look|need|expect)|responsibilities|key\s+responsibilities|your\s+(?:role|responsibilities|impact|mission)|duties|the\s+opportunity|who\s+(?:we|you)\s+are|we.{0,6}looking\s+for|your\s+day[\s-]to[\s-]day)/i;

  // Metadata line patterns — stripped regardless of position
  const META_LINE = [
    /^(?:job\s*title|position|role|title)\s*[:\-–]/i,
    /^(?:company|employer|organization|hiring\s*(?:company|team))\s*[:\-–]/i,
    /^(?:location|office|city|where\s+(?:we\s+)?work)\s*[:\-–]/i,
    /^(?:salary|pay|compensation|pay\s*range|package|rate)\s*[:\-–]/i,
    /^(?:employment|job|work|contract|schedule)\s*type\s*[:\-–]/i,
    /^(?:work\s*(?:model|mode|arrangement|type|setting))\s*[:\-–]/i,
    /^(?:seniority|level|career\s*level|experience\s*level)\s*[:\-–]/i,
    /^(?:department|team|division|group|org)\s*[:\-–]/i,
    /^(?:posted|date\s*posted|listing\s*date|listed)\s*[:\-–]/i,
    /^(?:apply\s*by|deadline|closing\s*date|application\s*(?:deadline|date))\s*[:\-–]/i,
    /^(?:req(?:uisition)?|job|listing|posting)\s*(?:id|#|number)\s*[:\-–]/i,
    /^(?:reports\s*to|reporting\s*line|manager)\s*[:\-–]/i,
    /^(?:industry|sector|vertical)\s*[:\-–]/i,
    /^(?:url|link|apply(?:\s*here)?|application\s*link|how\s*to\s*apply)\s*[:\-–]/i,
    /^(?:headcount|openings?|vacancies)\s*[:\-–]/i,
    /^(?:visa|sponsorship|authorization)\s*[:\-–]/i,
    // Standalone short-form metadata values (whole-line matches)
    /^(?:full[\s-]?time|part[\s-]?time|contract|freelance|temporary|temp|internship|apprenticeship)$/i,
    /^(?:remote|fully\s+remote|hybrid|on[\s-]?site|in[\s-]?(?:person|office))$/i,
    /^(?:senior|sr\.?|junior|jr\.?|mid[\s-]?level|entry[\s-]?level|staff|lead|principal|associate)$/i,
    /^[\$£€][\d,.\s]+(?:k|K|USD|GBP|EUR)?(?:\s*[-–—to]+\s*[\$£€]?[\d,.\s]+(?:k|K|USD|GBP|EUR)?)?(?:\s*(?:\/yr|per\s*year|annually|\/hour|\/hr))?$/,
    /^https?:\/\/\S+$/i,
    /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/,
    /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+\d{1,2},?\s*\d{4}$/i,
    // Pipe/bullet separated tag lines (e.g. "Full-time | Remote | $120k")
    /^[\w\s$£€.,\-–—|•·]+$(?=.*\|)/,
  ];

  const extractedVals = new Set(
    Object.entries(result)
    .filter(([k]) => k !== 'description')
    .map(([, v]) => v && v.toLowerCase().trim())
    .filter(Boolean)
  );

  const allLines = text.split('\n');

  // Try Strategy 1 first
  let bodyStart = -1;
  for (let i = 0; i < allLines.length; i++) {
    const l = allLines[i].trim();
    if (l && BODY_HEADER.test(l)) {
      bodyStart = i;
      break;
    }
  }
  if (bodyStart > 0) {
    result.description = allLines.slice(bodyStart).join('\n').trim();
    return result;
  }

  // Strategy 2: filter metadata lines, keep body content
  const cleaned = [];
  let bodyStarted = false;
  for (let i = 0; i < allLines.length; i++) {
    const raw = allLines[i];
    const l = raw.trim();
    if (!l) {
      if (bodyStarted) cleaned.push('');
      continue;
    }

    const isMeta = META_LINE.some(p => p.test(l)) ||
      extractedVals.has(l.toLowerCase())
      // pipe-delimited tag lines (Full-time | Remote | Senior)
      ||
      (/^[^.!?]{1,120}$/.test(l) && (l.match(/\|/g) || []).length >= 1 && l.split('|').every(seg => seg.trim().length < 40));

    if (isMeta && !bodyStarted) continue;

    bodyStarted = true;
    cleaned.push(raw);
  }

  result.description = cleaned.join('\n').trim() || text;
  return result;
}

function uniqueMatches(text, patterns) {
  const found = [];
  patterns.forEach(item => {
    const pattern = Array.isArray(item) ? item[0] : item.pattern;
    const label = Array.isArray(item) ? item[1] : item.label;
    if (pattern.test(text) && !found.includes(label)) found.push(label);
  });
  return found;
}

function extractPostingSection(text, headers, stopHeaders) {
  const lines = text.split('\n');
  const start = lines.findIndex(line => headers.some(h => h.test(line.trim())));
  if (start === -1) return '';
  const body = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line && stopHeaders.some(h => h.test(line))) break;
    body.push(lines[i]);
  }
  return body.join('\n').trim();
}

function findKnownSkills(text) {
  return parseJobRequirements(text).requirements.map(r => r.skill).sort((a, b) => a.localeCompare(b));
}

function analyzeJobPosting(rawText, parsed) {
  const text = rawText || '';
  const lower = text.toLowerCase();
  const description = parsed.description || text;
  const headers = [
    /^(?:requirements?|qualifications?|what\s+you(?:'|’)?ll\s+bring|you\s+have|must\s+have|required)\b/i,
    /^(?:preferred|nice[\s-]?to[\s-]?have|bonus|plus|desired)\b/i,
    /^(?:responsibilities|what\s+you(?:'|’)?ll\s+do|duties|your\s+impact|day[\s-]?to[\s-]?day)\b/i,
    /^(?:benefits|perks|what\s+we\s+offer|compensation)\b/i,
    /^(?:about\s+(?:us|the\s+company)|company\s+overview|culture)\b/i
  ];
  const requiredText = extractPostingSection(text, [headers[0]], headers.slice(1));
  const preferredText = extractPostingSection(text, [headers[1]], headers.filter(h => h !== headers[1]));
  const responsibilityText = extractPostingSection(text, [headers[2]], headers.filter(h => h !== headers[2]));
  const benefitsText = extractPostingSection(text, [headers[3]], headers.filter(h => h !== headers[3]));
  const cultureText = extractPostingSection(text, [headers[4]], headers.filter(h => h !== headers[4]));

  const parsedRequirements = parseJobRequirements(description);
  const requiredSkills = parsedRequirements.requirements.filter(r => r.priority === 'required').map(r => r.skill);
  const preferredSkills = parsedRequirements.requirements.filter(r => r.priority === 'preferred').map(r => r.skill);
  const otherSkills = parsedRequirements.requirements.filter(r => r.priority === 'unspecified').map(r => r.skill);
  const benefits = parseBenefits(benefitsText || text).slice(0, 8);

  const years = parsedRequirements.experience.map(r => `${r.minimum}${r.maximum !== null ? '-' + r.maximum : '+'} years ${r.skills.join(', ') || 'overall'} (${r.priority})`).join('; ');

  const logistics = uniqueMatches(lower, [
    [/\b(?:no\s+)?(?:visa\s+)?sponsorship\b|\bmust\s+be\s+authorized\b|\bus\s+citizen\b|\bgreen\s+card\b/, 'Work authorization called out'],
    [/\bsecurity\s+clearance\b|\bsecret\s+clearance\b|\btop\s+secret\b|\bpublic\s+trust\b/, 'Clearance requirement'],
    [/\btravel\s+(?:up\s+to\s+)?\d+%|\d+%\s+travel\b/, 'Travel expected'],
    [/\bportfolio\b|\bwork\s+samples?\b/, 'Portfolio/work samples requested'],
    [/\bcover\s+letter\b/, 'Cover letter requested'],
    [/\bassessment\b|\btake[\s-]?home\b|\bcoding\s+(?:challenge|test)\b|\bcase\s+study\b/, 'Assessment likely']
  ]);

  const redFlags = uniqueMatches(lower, [
    [/\bfast[\s-]?paced\s+environment\b/, 'Fast-paced wording'],
    [/\bwear\s+many\s+hats\b|\bjack\s+of\s+all\s+trades\b/, 'Broad/unfocused responsibilities'],
    [/\brockstar\b|\bninja\b|\bguru\b|\bwizard\b/, 'Hype-heavy title language'],
    [/\bmust\s+be\s+available\s+24\/7\b|\bon\s+call\b|\bweekends?\b/, 'Possible schedule pressure'],
    [/\bunpaid\b|\bvolunteer\b|\bequity\s+only\b/, 'Possible unpaid or equity-only work'],
    [/\bentry[\s-]?level\b[\s\S]{0,250}\b(?:5|6|7|8|9|10)\+?\s+years?\b/, 'Entry-level role asks for high experience'],
    [/\bcompetitive\s+(?:salary|pay|compensation)\b/, 'Compensation is vague']
  ]);
  if (!parsed.salary) redFlags.push('No salary detected');
  if (!parsed.location && !parsed.workType) redFlags.push('Location/work model unclear');

  const effortSignals = logistics.filter(x => ['Cover letter requested', 'Portfolio/work samples requested', 'Assessment likely'].includes(x));
  if (/\bmultiple\s+interviews?\b|\bpanel\s+interview\b|\bfinal\s+round\b|\btechnical\s+interview\b/i.test(text)) effortSignals.push('Multi-step interview process');
  const effort = effortSignals.length >= 3 ? 'Heavy Lift' : effortSignals.length >= 1 || (description.length > 6500) ? 'Medium Effort' : 'Quick Apply';

  let qualityScore = 100;
  if (!parsed.salary) qualityScore -= 18;
  if (!parsed.workType) qualityScore -= 10;
  if (!parsed.location) qualityScore -= 8;
  if (!parsed.jobType) qualityScore -= 6;
  if (!parsedRequirements.requirements.length) qualityScore -= 10;
  if (!benefits.length) qualityScore -= 8;
  qualityScore -= Math.min(redFlags.length * 7, 28);
  qualityScore = Math.max(0, Math.min(100, qualityScore));

  const qualityLabel = qualityScore >= 80 ? 'Strong posting' : qualityScore >= 60 ? 'Worth reviewing' : 'Needs caution';
  const tailoring = [];
  if (requiredSkills.length) tailoring.push(`Mirror these keywords: ${requiredSkills.slice(0, 5).join(', ')}`);
  if (years) tailoring.push(`Make your experience level obvious: ${years}`);
  if (responsibilityText) tailoring.push('Match 1-2 resume bullets to the responsibility language.');
  if (preferredSkills.length) tailoring.push(`Bonus keywords if truthful: ${preferredSkills.slice(0, 4).join(', ')}`);
  if (logistics.includes('Cover letter requested')) tailoring.push('Draft a short cover letter tied to the company and role outcomes.');

  return {
    qualityScore,
    qualityLabel,
    effort,
    years,
    requiredSkills,
    preferredSkills,
    otherSkills,
    requirements: parsedRequirements.requirements,
    experience: parsedRequirements.experience,
    benefits,
    logistics,
    redFlags,
    tailoring: tailoring.slice(0, 5),
    cultureSignals: uniqueMatches(cultureText || lower, [
      [/\bcollaborat(?:e|ion|ive)\b/, 'Collaboration'],
      [/\bownership\b|\bautonomy\b/, 'Ownership'],
      [/\bmentor(?:ing|ship)?\b|\bcoaching\b/, 'Mentorship'],
      [/\bdiversity\b|\binclusion\b|\bequity\b/, 'DEI language'],
      [/\bcustomer[\s-]?focused\b|\bcustomer\s+obsessed\b/, 'Customer focus']
    ]).slice(0, 6)
  };
}

function renderSmartPasteAnalysis(analysis) {
  const el = document.getElementById('smart-paste-analysis');
  if (!el || !analysis) return;
  const scoreClass = analysis.qualityScore >= 80 ? 'good' : analysis.qualityScore >= 60 ? 'warn' : 'bad';
  const chips = items => items.length ? items.map(item => `<span class="jpa-chip">${escHtml(item)}</span>`).join('') : '<span class="jpa-empty">Nothing obvious detected</span>';
  el.style.display = '';
  el.innerHTML = `
    <div class="jpa-head">
      <div>
        <div class="jpa-kicker">Job Posting Analyzer</div>
        <div class="jpa-title">${analysis.qualityLabel}</div>
      </div>
      <div class="jpa-score ${scoreClass}">${analysis.qualityScore}<span>/100</span></div>
      <div class="jpa-effort">${escHtml(analysis.effort)}</div>
    </div>
    <div class="jpa-grid">
      <div class="jpa-block"><div class="jpa-label">Required Skills</div><div class="jpa-chips">${chips(analysis.requiredSkills)}</div></div>
      <div class="jpa-block"><div class="jpa-label">Preferred Skills</div><div class="jpa-chips">${chips(analysis.preferredSkills)}</div></div>
      <div class="jpa-block"><div class="jpa-label">Other Mentioned Skills</div><div class="jpa-chips">${chips(analysis.otherSkills || [])}</div></div>
      <div class="jpa-block"><div class="jpa-label">Logistics</div><div class="jpa-chips">${chips([analysis.years, ...analysis.logistics].filter(Boolean))}</div></div>
      <div class="jpa-block"><div class="jpa-label">Benefits</div><div class="jpa-chips">${chips(analysis.benefits)}</div></div>
      <div class="jpa-block"><div class="jpa-label">Culture Signals</div><div class="jpa-chips">${chips(analysis.cultureSignals)}</div></div>
      <div class="jpa-block ${analysis.redFlags.length ? 'has-flags' : ''}"><div class="jpa-label">Watchouts</div><div class="jpa-chips">${chips(analysis.redFlags)}</div></div>
    </div>
    ${analysis.tailoring.length ? `<div class="jpa-tailor"><div class="jpa-label">Resume Tailoring</div>${analysis.tailoring.map(t => `<div class="jpa-tip">${escHtml(t)}</div>`).join('')}</div>` : ''}
  `;
}

function flashField(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('field-flashed');
  void el.offsetWidth; // reflow to restart animation
  el.classList.add('field-flashed');
  el.addEventListener('animationend', () => el.classList.remove('field-flashed'), {
    once: true
  });
}

/* ══════════════════════════════════════════════════════════
   ADD / EDIT JOB
   ══════════════════════════════════════════════════════════ */
function scanDescriptionBenefits() {
  const description = document.getElementById('job-description').value;
  const field = document.getElementById('job-benefits');
  const evidence = extractBenefitsEvidence(description);
  const links = findBenefitsPageLinks(description);
  if (evidence && !field.value.trim()) field.value = evidence;
  if (links.length && !document.getElementById('benefits-source-url').value) {
    document.getElementById('benefits-source-url').value = links[0];
  }
  document.getElementById('benefits-scan-status').textContent = evidence ?
    (field.value === evidence ? 'Benefits extracted from the description. Review before saving.' : 'Benefits detected. Your existing benefits text was kept.') :
    links.length ? 'Benefits page link found. Choose Read benefits page, or paste its text below.' : 'Benefits not listed. Add a company benefits link or paste its text to check.';
  return evidence;
}

function addCompanyBenefits(text, sourceUrl) {
  const evidence = extractBenefitsEvidence(text);
  const status = document.getElementById('benefits-scan-status');
  if (!evidence) {
    status.textContent = 'No listed benefits detected in this page text. Review the page manually.';
    return;
  }
  const field = document.getElementById('job-benefits');
  const entry = `Company-wide benefits — confirm for this role\n${evidence}\nSource: ${sourceUrl || 'Pasted company page text (link not supplied)'}`;
  if (!field.value.includes(entry)) field.value = [field.value.trim(), entry].filter(Boolean).join('\n\n');
  status.textContent = 'Company benefits added with source information. Confirm eligibility for this role.';
}

async function scanBenefitsPage() {
  const input = document.getElementById('benefits-source-url');
  const status = document.getElementById('benefits-scan-status');
  let url;
  try {
    url = new URL(input.value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid URL');
  } catch {
    status.textContent = 'Enter a valid http or https benefits page link.';
    return;
  }
  const button = document.getElementById('scan-benefits-page-btn');
  const editId = document.getElementById('job-edit-id').value;
  const controller = new AbortController();
  // Closing/reopening the form invalidates an in-flight response.
  const requestId = Symbol();
  button.benefitsRequest = requestId;
  button.disabled = true;
  status.textContent = 'Reading benefits page…';
  const timeout = setTimeout(() => controller.abort(), 12000);
  const isCurrent = () => button.benefitsRequest === requestId && input.value.trim() === url.href && document.getElementById('job-edit-id').value === editId;
  input.value = url.href;
  try {
    const response = await fetch(url.href, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer'
    });
    if (!response.ok) throw new Error('Page unavailable');
    const html = await response.text();
    if (!isCurrent()) return;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript, nav, footer, header').forEach(node => node.remove());
    doc.querySelectorAll('p, li, div, section, h1, h2, h3, br').forEach(node => node.appendChild(doc.createTextNode('\n')));
    addCompanyBenefits(doc.body.textContent, response.url || url.href);
  } catch {
    if (isCurrent()) status.textContent = 'This page could not be read automatically. Open the link and paste its benefits text below.';
  } finally {
    clearTimeout(timeout);
    if (button.benefitsRequest === requestId) button.disabled = false;
  }
}

function updateJobSourceFromUrl() {
  const source = document.getElementById('job-source');
  if (source.value.trim() && source.dataset.inferred !== 'true') return;
  source.value = inferJobSource(document.getElementById('job-url').value);
  source.dataset.inferred = source.value ? 'true' : 'false';
}

/* Check role/company and posting identity before warning about possible duplicate applications. */
function findMatchingJobs(role, company, excludeId = '', url = '') {
  const normalize = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const roleKey = normalize(role);
  const companyKey = normalize(company);
  const urlKey = duplicatePostingKey(url);
  return state.jobs.filter(job => job.id !== excludeId &&
    ((roleKey && companyKey && normalize(job.role) === roleKey && normalize(job.company) === companyKey) ||
      (urlKey && duplicatePostingKey(job.url) === urlKey)));
}

function duplicatePostingKey(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|trk$|trackingId$|ref$|refId$)/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.hostname.toLowerCase().replace(/^www\./, '') + url.pathname.replace(/\/$/, '') + url.search;
  } catch {
    return '';
  }
}

function updateJobDuplicateNotice() {
  const notice = document.getElementById('job-duplicate-notice');
  if (!notice) return;
  const matches = findMatchingJobs(
    document.getElementById('job-role').value,
    document.getElementById('job-company').value,
    document.getElementById('job-edit-id').value,
    document.getElementById('job-url').value
  );
  notice.hidden = !matches.length;
  notice.replaceChildren();
  if (!matches.length) return;

  const hasApplied = matches.some(job => job.dateApplied || ['applied', 'screening', 'interview', 'offer', 'declined', 'withdrew', 'ghosted'].includes(job.stage));
  const heading = document.createElement('strong');
  const icon = document.createElement('span');
  icon.className = 'job-duplicate-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '\u21ba';
  heading.textContent = hasApplied ? 'You\u2019ve applied to this role before' : 'Seen this role before?';
  const header = document.createElement('div');
  header.className = 'job-duplicate-heading';
  header.append(icon, heading);
  const description = document.createElement('p');
  description.textContent = `A matching company and title or posting URL already appears in your tracker. You can still save another entry if this is a new opening.`;
  notice.append(header, description);
  matches.forEach(job => {
    const row = document.createElement('div');
    row.className = 'job-duplicate-entry';
    const summary = document.createElement('span');
    summary.textContent = `${job.role} at ${job.company}${job.dateApplied ? ' \u00b7 Applied ' + formatDate(job.dateApplied + 'T12:00:00') : ''}`;
    const badge = document.createElement('span');
    badge.className = 'stage-badge stage-' + (STAGES.includes(job.stage) ? job.stage : 'saved');
    badge.textContent = STAGE_LABELS[job.stage] || 'Saved';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-ghost btn-sm';
    button.textContent = 'View entry';
    button.addEventListener('click', () => {
      closeModal('modal-job');
      openJobDetail(job.id);
    });
    row.append(summary, badge, button);
    notice.appendChild(row);
  });
}

function updateSalaryPreview(detectPeriod = false) {
  const input = document.getElementById('job-salary');
  const select = document.getElementById('job-pay-period');
  const split = splitSalaryAndPayPeriod(input.value.trim());
  if (detectPeriod && input.value.trim() && (!split.payPeriodInferred || select.dataset.manual !== 'true')) select.value = split.payPeriod;
  document.getElementById('job-salary-preview').textContent = input.value.trim() ?
    `Preview: ${formatSalaryWithPayPeriod(input.value.trim(), select.value)}${split.payPeriodInferred && select.dataset.manual !== 'true' ? ' · Pay period estimated; confirm above.' : ''}` :
    'Enter an amount or range. Add /hr or per year to set the pay period.';
}

function updateJobFormSteps() {
  const tabs = [...document.querySelectorAll('#job-modal-tabs .modal-tab-btn')];
  const index = tabs.findIndex(tab => tab.classList.contains('active'));
  document.getElementById('job-form-prev').hidden = index <= 0;
  document.getElementById('job-form-next').hidden = index === tabs.length - 1;
  document.getElementById('job-form-next').textContent = index === 0 ? 'Next: description' : 'Next: application';
}

function previewJobDate(id) {
  const input = document.getElementById(id);
  const result = parseJobDate(input.value);
  const future = result && result.date > jobDateISO(new Date());
  const invalid = !result || (id !== 'job-deadline' && future) || (id !== 'job-date-posted' && result.approximate);
  input.setAttribute('aria-invalid', String(invalid));
  document.getElementById(`${id}-hint`).textContent = invalid ?
    'Use YYYY-MM-DD, a month/day/year or day/month/year date, a month name, today, or 28 days ago.' + (id === 'job-deadline' ? ' You can also use in 7 days.' : ' Future dates are not allowed.') + (id !== 'job-date-posted' ? ' Use a specific day, without +.' : '') :
    !result.date ? 'Optional — leave blank if unknown.' :
    `${result.approximate ? 'On or before ' : 'Date: '}${formatDate(result.date + 'T12:00:00')}${result.approximate ? ' (exact posting date unknown)' : ''}${result.inputOrder ? ` · Interpreted as ${result.inputOrder === 'dmy' ? 'DD/MM/YYYY' : 'MM/DD/YYYY'} (Settings → Date format).` : ''}`;
  const picker = document.querySelector(`.job-date-picker[data-date-target="${id}"]`);
  if (picker) picker.value = result && !invalid ? result.date : '';
  return invalid ? null : result;
}

/* Use the same form for creation and editing, resetting transient review state before loading job values. */
function openAddJobModal(editId = null, defaults = {}) {
  const job = editId ? state.jobs.find(j => j.id === editId) : null;
  document.getElementById('job-smart-paste-original').value = '';
  resetSmartPasteReview();
  document.getElementById('job-save-error').hidden = true;

  document.getElementById('modal-job-title').textContent = job ? 'Edit Job' : 'Add New Job';
  document.getElementById('job-form-subtitle').textContent = job ? 'Update the details you know. Your saved information is ready below.' : 'Start with role and company. Everything else can wait.';
  document.getElementById('save-job-btn').textContent = job ? 'Save changes' : 'Add job';
  document.getElementById('job-modal-back-btn').style.display = editId ? '' : 'none';
  document.getElementById('job-edit-id').value = editId || '';
  document.getElementById('job-role').value = job ? job.role || '' : '';
  document.getElementById('job-company').value = job ? job.company || '' : '';
  document.getElementById('job-source').value = job ? job.source || '' : '';
  document.getElementById('job-source').dataset.inferred = job && job.sourceInferred ? 'true' : 'false';
  document.getElementById('job-department').value = job ? job.department || '' : '';
  // Reveal existing optional details when editing; keep a new job's form compact.
  document.getElementById('job-role-extras').open = Boolean(job && (job.department || job.seniority || job.jobType));

  // Show/clear the "Auto-filled" indicator on the department label
  const deptLabel = document.querySelector('label[for="job-department"], #job-department').closest('.form-group').querySelector('.form-label');
  const existingFormTag = deptLabel ? deptLabel.querySelector('.inferred-tag') : null;
  if (existingFormTag) existingFormTag.remove();
  if (job && job.departmentInferred && deptLabel) {
    const tag = document.createElement('span');
    tag.className = 'inferred-tag';
    tag.title = 'Auto-filled from job title / description';
    tag.textContent = '✦ Auto-filled';
    deptLabel.appendChild(tag);
    // Remove the tag as soon as the user manually edits the field
    document.getElementById('job-department').addEventListener('input', function clearTag() {
      tag.remove();
      this.removeEventListener('input', clearTag);
    }, {
      once: true
    });
  }

  const [primaryLocation = '', ...additionalLocations] = getJobLocations(job);
  document.getElementById('job-location').value = primaryLocation;
  document.getElementById('job-additional-locations').value = additionalLocations.join('\n');
  document.getElementById('job-url').value = job ? job.url || '' : '';
  updateJobSourceFromUrl();
  const salaryParts = splitSalaryAndPayPeriod(job ? job.salary || '' : '');
  const salaryInput = document.getElementById('job-salary');
  const salaryPeriodSelect = document.getElementById('job-pay-period');
  salaryInput.value = salaryParts.salary;
  salaryPeriodSelect.value = salaryParts.payPeriod;
  salaryPeriodSelect.dataset.manual = job ? 'true' : 'false';
  updateSalaryPreview();

  const salaryLabel = salaryInput.closest('.form-group').querySelector('.form-label');
  const existingSalaryTag = salaryLabel ? salaryLabel.querySelector('.inferred-tag') : null;
  if (existingSalaryTag) existingSalaryTag.remove();
  if (job && job.salaryPayPeriodInferred && salaryLabel) {
    const tag = document.createElement('span');
    tag.className = 'inferred-tag';
    tag.title = 'Pay period inferred from the saved salary value';
    tag.textContent = '✦ Auto-filled pay rate';
    salaryLabel.appendChild(tag);
    const clearSalaryTag = () => tag.remove();
    salaryInput.addEventListener('input', clearSalaryTag, {
      once: true
    });
    salaryPeriodSelect.addEventListener('change', clearSalaryTag, {
      once: true
    });
  }
  document.getElementById('job-date-posted').value = job && job.datePosted ? `${job.datePostedApproximate ? 'On or before ' : ''}${job.datePosted}` : '';
  document.getElementById('job-date-applied').value = job ? job.dateApplied || '' : '';
  document.getElementById('job-deadline').value = job ? job.deadline || '' : '';
  ['job-date-posted', 'job-date-applied', 'job-deadline'].forEach(previewJobDate);
  document.querySelector('.job-benefits-source').open = false;
  document.getElementById('job-stage').value = job ? job.stage || 'saved' : defaults.stage || 'saved';
  document.getElementById('job-seniority').value = job ? job.seniority || '' : '';
  ['job-seniority', 'job-type', 'job-work-type'].forEach(id => {
    const field = document.getElementById(id);
    field.classList.remove('inferred');
    field.title = '';
  });
  document.getElementById('job-type').value = job ? job.jobType || '' : '';
  resetContractConversion(job);
  document.getElementById('job-work-type').value = job ? job.workType || '' : '';
  setJobDurationValue(job ? job.duration || '' : '');
  setHybridDaysValue(job ? job.hybridDays || '' : '');
  updateHybridDaysVisibility(false);
  updateJobDurationVisibility(false);

  // Show/clear the "Auto-filled" indicator on the work type label
  const workTypeSelect = document.getElementById('job-work-type');
  const workTypeLabel = workTypeSelect.closest('.form-group').querySelector('.form-label');
  const existingWorkTag = workTypeLabel ? workTypeLabel.querySelector('.inferred-tag') : null;
  if (existingWorkTag) existingWorkTag.remove();
  if (job && job.workTypeInferred && workTypeLabel) {
    const tag = document.createElement('span');
    tag.className = 'inferred-tag';
    tag.title = 'Auto-filled from job description';
    tag.textContent = '✦ Auto-filled';
    workTypeLabel.appendChild(tag);
    workTypeSelect.addEventListener('change', function clearTag() {
      tag.remove();
      this.removeEventListener('change', clearTag);
    }, {
      once: true
    });
  }

  document.getElementById('job-description').value = job ? job.description || '' : '';
  document.getElementById('job-benefits').value = job ? job.benefits || '' : '';
  document.getElementById('benefits-source-url').value = '';
  document.getElementById('benefits-source-text').value = '';
  document.getElementById('benefits-scan-status').textContent = 'Only listed benefits are extracted. Review before saving.';
  document.getElementById('scan-benefits-page-btn').benefitsRequest = null;
  document.getElementById('scan-benefits-page-btn').disabled = false;
  document.getElementById('job-company-notes').value = job ? job.companyNotes || '' : '';
  document.getElementById('job-notes').value = job ? job.notes || '' : '';
  document.getElementById('job-cover-letter').value = job ? job.coverLetter || '' : '';
  document.getElementById('job-company-extras').open = Boolean(job && (job.benefits || job.companyNotes));
  document.getElementById('job-cover-letter-section').open = Boolean(job && job.coverLetter);
  document.getElementById('job-cover-letter-section').resetComposer?.();
  if (typeof resetApplicationWriting === 'function') resetApplicationWriting(job);
  const vaultSel = document.getElementById('job-resume-vault-select');
  if (vaultSel) {
    vaultSel.innerHTML = buildVaultOptions();
    vaultSel.value = job ? (job.resumeVaultId || '') : '';
  }

  // Reset smart paste panel (hide for edits, show trigger for new jobs)
  const spPanel = document.getElementById('smart-paste-panel');
  const spTrigger = document.getElementById('smart-paste-trigger');
  const spInput = document.getElementById('smart-paste-input');
  if (spPanel) {
    spPanel.classList.remove('open');
    spPanel.style.display = '';
  }
  if (spTrigger) spTrigger.style.display = '';
  document.getElementById('show-smart-paste-btn') ?.style.setProperty('display', editId ? 'none' : '');
  if (spInput) spInput.value = '';
  const spAnalysis = document.getElementById('smart-paste-analysis');
  if (spAnalysis) {
    spAnalysis.style.display = 'none';
    spAnalysis.innerHTML = '';
  }
  // Clear any leftover auto-fill tags
  document.querySelectorAll('#modal-job .inferred-tag').forEach(t => t.remove());

  // Reset to first tab
  document.querySelectorAll('#job-modal-tabs .modal-tab-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
  document.querySelectorAll('#modal-job .modal-tab-panel').forEach((p, i) => p.classList.toggle('active', i === 0));
  updateJobFormSteps();

  updateJobDuplicateNotice();
  document.querySelector('#modal-job .modal-body').scrollTop = 0;
  openModal('modal-job');
}

/* Keep the form open and explain storage failures so the user can recover without losing their draft. */
function saveJob() {
  const errorMessage = document.getElementById('job-save-error');
  errorMessage.hidden = true;
  try {
    submitJob();
  } catch (error) {
    console.error('PipelineTrack could not save the job:', error);
    errorMessage.textContent = _isStorageQuotaError(error) ?
      'Browser storage is full. Your form is still here. Export a backup, free space in the Resume Vault, then try again.' :
      error.name === 'SecurityError' ?
      'Your browser is blocking storage for this site. Allow site storage, then try again. Your form has been kept.' :
      'Could not save this job. Your form has been kept. Please check the browser console for the error details.';
    errorMessage.hidden = false;
  }
}

/* Validate form values, recompute analysis, and persist the job before completing the modal workflow. */
function submitJob() {
  const editId = document.getElementById('job-edit-id').value;
  if (!editId) fillMissingJobDetailsOnSave();
  updateJobSourceFromUrl();
  const role = document.getElementById('job-role').value.trim();
  const company = document.getElementById('job-company').value.trim();
  if (!role || !company) {
    document.querySelector('#job-modal-tabs [data-tab="details"]').click();
    document.getElementById(!role ? 'job-role' : 'job-company').focus();
    toast('Role and Company are required.', 'error');
    return;
  }

  const description = document.getElementById('job-description').value;
  const conversionDate = document.getElementById('job-conversion-date').value;
  if (conversionDate && !isContractConversionDate(conversionDate)) {
    document.querySelector('#job-modal-tabs [data-tab="details"]').click();
    document.getElementById('job-conversion-section').open = true;
    document.getElementById('job-conversion-date').focus();
    toast('Review the conversion date before saving.', 'error');
    return;
  }
  const dates = {};
  for (const id of ['job-date-posted', 'job-date-applied', 'job-deadline']) {
    dates[id] = previewJobDate(id);
    if (!dates[id]) {
      document.querySelector('#job-modal-tabs [data-tab="application"]').click();
      document.getElementById(id).focus();
      toast('Review the highlighted date before saving.', 'error');
      return;
    }
  }

  const typedDept = document.getElementById('job-department').value.trim();
  const inferredDept = !typedDept ? inferDepartment(role, description) : null;
  const department = typedDept || inferredDept || '';
  const departmentInferred = !typedDept && !!inferredDept;

  const [primaryLocation = '', ...additionalLocations] = normalizeJobLocations([
    ...document.getElementById('job-location').value.split(';'),
    ...document.getElementById('job-additional-locations').value.split(/\r?\n/)
  ]);
  const titleMetadata = parseRoleMetadata(role);
  const jobData = {
    role,
    company,
    source: document.getElementById('job-source').value.trim(),
    sourceInferred: document.getElementById('job-source').dataset.inferred === 'true',
    department,
    departmentInferred,
    location: primaryLocation,
    additionalLocations,
    url: document.getElementById('job-url').value.trim(),
    salary: formatSalaryWithPayPeriod(document.getElementById('job-salary').value.trim(), document.getElementById('job-pay-period').value),
    salaryPayPeriodInferred: false,
    datePosted: dates['job-date-posted'].date,
    datePostedApproximate: dates['job-date-posted'].approximate,
    dateApplied: dates['job-date-applied'].date,
    deadline: dates['job-deadline'].date,
    seniority: document.getElementById('job-seniority').value || titleMetadata.seniority,
    jobType: document.getElementById('job-type').value || titleMetadata.jobType,
    contractConversion: normalizeContractConversion({
      status: document.getElementById('job-conversion-status').value,
      jobType: document.getElementById('job-conversion-type').value,
      salary: formatSalaryWithPayPeriod(splitSalaryAndPayPeriod(document.getElementById('job-conversion-salary').value.trim()).salary, document.getElementById('job-conversion-period').value),
      date: conversionDate,
      notes: document.getElementById('job-conversion-notes').value
    }),
    duration: isDurationJobType(document.getElementById('job-type').value || titleMetadata.jobType) ? document.getElementById('job-duration').value.trim() : '',
    ...(() => {
      const typed = document.getElementById('job-work-type').value;
      const inferred = !typed ? (titleMetadata.workType || inferWorkType(description)) : null;
      return {
        workType: typed || inferred || '',
        workTypeInferred: !typed && !!inferred,
        hybridDays: isHybridWorkType(typed || inferred || '') ? document.getElementById('job-hybrid-days').value.trim() : ''
      };
    })(),
    stage: document.getElementById('job-stage').value,
    description,
    benefits: document.getElementById('job-benefits').value.trim() || extractBenefitsEvidence(description),
    companyNotes: document.getElementById('job-company-notes').value.trim(),
    notes: document.getElementById('job-notes').value.trim(),
    coverLetter: document.getElementById('job-cover-letter').value.trim(),
    ...(typeof readApplicationWriting === 'function' ? readApplicationWriting() : {}),
    resumeVaultId: document.getElementById('job-resume-vault-select') ?.value || '',
    resumeVersion: (document.getElementById('job-resume-version') ?.value || '').trim(),
  };

  const priorJob = state.jobs.find(job => job.id === editId);
  const selectedResume = (state.resumes || []).find(resume => resume.id === jobData.resumeVaultId);
  jobData.resumeSnapshot = applicationResumeForSave(priorJob, selectedResume);
  jobData.resumeFileName = selectedResume ? selectedResume.name :
    (!jobData.resumeVaultId && !priorJob?.resumeVaultId ? priorJob?.resumeFileName || '' : '');
  jobData.excludedSkills = priorJob ?.excludedSkills || [];
  const analysis = analyzeJobForRole(jobData);
  const pastedPosting = document.getElementById('job-smart-paste-original').value;
  if (pastedPosting || (description.trim() && !priorJob ?.postingSnapshot)) {
    jobData.postingSnapshot = {
      text: pastedPosting || description,
      url: jobData.url,
      capturedAt: new Date().toISOString()
    };
  }
  Object.assign(jobData, {
    fitScore: analysis.score,
    matched: analysis.matched,
    requirements: analysis.requirements,
    parserVersion: analysis.parserVersion,
    experience: analysis.experience,
    missing: analysis.missing,
    roleProfile: analysis.roleProfile,
    jobQualityScore: analysis.jobQualityScore,
    jobFitScore: analysis.jobFitScore,
    redFlags: analysis.redFlags,
  });

  const previousJobs = JSON.parse(JSON.stringify(state.jobs));
  const previousGoals = JSON.parse(JSON.stringify(state.goals));
  if (editId) {
    const idx = state.jobs.findIndex(j => j.id === editId);
    if (idx !== -1) {
      const locationsChanged = JSON.stringify(getJobLocations(priorJob)) !== JSON.stringify(getJobLocations(jobData));
      state.jobs[idx] = {
        ...state.jobs[idx],
        ...jobData,
        ...(locationsChanged ? { coords: undefined } : {})
      };
    }
  } else {
    state.jobs.push({
      id: uid(),
      dateAdded: new Date().toISOString(),
      ...jobData
    });
  }

  let saveWarning = '';
  try {
    save();
  } catch (error) {
    // Jobs are written first. A later workspace write must not make a saved
    // job look unsuccessful or allow another click to add it a second time.
    let jobPersisted = false;
    try {
      jobPersisted = unpackStorageValue(localStorage.getItem('pt_jobs')) === JSON.stringify(state.jobs);
    } catch {
      /* Storage may be blocked entirely. */ }
    if (!jobPersisted) {
      state.jobs = previousJobs;
      state.goals = previousGoals;
      throw error;
    }
    console.error('Job saved, but other workspace data could not be saved:', error);
    saveWarning = 'Job saved, but other workspace data could not be saved. Export a backup and check browser storage.';
  }
  closeModal('modal-job');
  toast(saveWarning || (editId ? 'Job updated.' : 'Job added!'), saveWarning ? 'error' : 'success');
  if (!editId) checkMilestoneToast(state.jobs.length);
  if (!editId && jobData.stage === 'offer') setTimeout(launchConfetti, 300);
  renderView(state.activeView);
  if (editId) openJobDetail(editId);
}

/* ══════════════════════════════════════════════════════════
   JOB COMPARISON
   ══════════════════════════════════════════════════════════ */
let _compareSearch = '';

function openComparePickerModal() {
  _compareSearch = '';
  renderComparePicker('');
  openModal('modal-compare');
}

function renderComparePicker(search) {
  const list = document.getElementById('compare-picker-list');
  const btn = document.getElementById('compare-go-btn');
  const counter = document.getElementById('compare-selected-counter');
  const clearBtn = document.getElementById('compare-clear-btn');
  if (!list) return;

  const q = search.trim().toLowerCase();
  const jobs = state.jobs.filter(j => !['archived'].includes(j.stage));
  const filtered = q ?
    jobs.filter(j => j.role.toLowerCase().includes(q) || j.company.toLowerCase().includes(q)) :
    jobs;

  const checked = Array.from(list.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value);

  list.innerHTML = filtered.length === 0 ?
    '<p class="empty-msg">No jobs found.</p>' :
    filtered.map((j, i) => {
      const isChecked = checked.includes(j.id);
      const fitLabel = j.fitScore !== null && j.fitScore !== undefined ? `${j.fitScore}%` : 'No score';
      return `<label class="compare-picker-item${isChecked ? ' selected' : ''}" style="animation-delay:${i * 35}ms">
          <input type="checkbox" value="${j.id}" ${isChecked ? 'checked' : ''}/>
          <div class="compare-picker-check">${isChecked ? '✓' : ''}</div>
          <div class="compare-picker-info">
            <div class="compare-picker-role">${escHtml(j.role)}</div>
            ${jobDepartmentBadge(j)}<div class="compare-picker-company">${escHtml(j.company)}${j.location ? ' · ' + escHtml(j.location) : ''}</div>
          </div>
          <span class="fit-badge ${fitBadgeClass(j.fitScore)}">${fitLabel}</span>
          <span class="stage-badge stage-${j.stage}" style="font-size:10px">${STAGE_LABELS[j.stage]}</span>
        </label>`;
    }).join('');

  function updateCount() {
    const total = list.querySelectorAll('input:checked').length;
    if (btn) {
      btn.disabled = total < 2;
      btn.textContent = total >= 2 ? `Compare ${total} Jobs` : 'Select 2–3 Jobs';
    }
    if (counter) {
      counter.textContent = `${total} / 3 selected`;
      counter.classList.toggle('ready', total >= 2);
    }
    if (clearBtn) clearBtn.style.display = total > 0 ? '' : 'none';
  }

  list.querySelectorAll('.compare-picker-item').forEach(item => {
    item.addEventListener('change', () => {
      const cb = item.querySelector('input');
      const check = item.querySelector('.compare-picker-check');
      const total = list.querySelectorAll('input:checked').length;
      if (total > 3) {
        cb.checked = false;
        item.classList.remove('selected');
        if (check) check.textContent = '';
        toast('Select up to 3 jobs to compare.', 'error');
        updateCount();
        return;
      }
      item.classList.toggle('selected', cb.checked);
      if (check) check.textContent = cb.checked ? '✓' : '';
      updateCount();
    });
  });

  updateCount();
}

function runComparison() {
  const list = document.getElementById('compare-picker-list');
  const pickerView = document.getElementById('compare-picker-view');
  const resultView = document.getElementById('compare-result-view');
  const backBtn = document.getElementById('compare-back-btn');
  const ids = Array.from(list.querySelectorAll('input:checked')).map(cb => cb.value);
  if (ids.length < 2) {
    toast('Select at least 2 jobs.', 'error');
    return;
  }
  const jobs = ids.map(id => state.jobs.find(j => j.id === id)).filter(Boolean);
  pickerView.style.animation = 'compareViewOut 0.2s ease forwards';
  setTimeout(() => {
    pickerView.style.display = 'none';
    pickerView.style.animation = '';
    renderComparisonGrid(jobs);
    resultView.style.display = '';
    resultView.classList.add('compare-view-in');
    resultView.addEventListener('animationend', () => resultView.classList.remove('compare-view-in'), {
      once: true
    });
    if (backBtn) backBtn.style.display = '';
  }, 200);
}

function renderComparisonGrid(jobs) {
  const grid = document.getElementById('compare-result-grid');
  if (!grid) return;

  const COL_COLORS = ['#6366f1', '#f59e0b', '#10b981'];
  const CIRCUMFERENCE = 2 * Math.PI * 24;

  const maxFit = Math.max(...jobs.map(j => j.fitScore ?? -1));

  function parseSalaryNum(s) {
    if (!s) return null;
    const nums = s.replace(/,/g, '').match(/\d+(\.\d+)?/g);
    if (!nums) return null;
    const vals = nums.map(Number).map(n => n < 1500 ? n * 1000 : n);
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }

  const salaryNums = jobs.map(j => parseSalaryNum(j.salary));
  const maxSalary = Math.max(...salaryNums.filter(Boolean));

  grid.style.gridTemplateColumns = `repeat(${jobs.length}, 1fr)`;

  grid.innerHTML = jobs.map((j, i) => {
    const color = COL_COLORS[i % COL_COLORS.length];
    const isWinner = j.fitScore !== null && j.fitScore !== undefined && j.fitScore === maxFit && maxFit >= 0;
    const fitScore = (j.fitScore !== null && j.fitScore !== undefined) ? j.fitScore : null;
    const fitColor = fitScore >= 70 ? 'var(--green)' : fitScore >= 40 ? 'var(--yellow)' : fitScore !== null ? 'var(--red)' : 'var(--text-muted)';
    const fitSub = fitScore >= 70 ? 'Strong fit' : fitScore >= 40 ? 'Moderate fit' : fitScore !== null ? 'Low fit' : 'No score';
    const dashOffset = fitScore !== null ? CIRCUMFERENCE * (1 - fitScore / 100) : CIRCUMFERENCE;
    const salaryNum = salaryNums[i];
    const salaryPct = (maxSalary && salaryNum) ? Math.round((salaryNum / maxSalary) * 100) : 0;
    const parsedBenefits = j.benefits ? parseBenefits(j.benefits) : [];
    return `<div class="compare-col${isWinner ? ' is-winner' : ''}" style="--col-accent:${color}">
      <div class="compare-col-header">
        ${isWinner ? '<div class="compare-col-winner-badge" title="Best fit score">👑</div>' : ''}
        <div class="compare-col-role">${escHtml(j.role)}</div>
        ${jobDepartmentBadge(j)}<div class="compare-col-company">${escHtml(j.company)}${j.location ? ' · ' + escHtml(j.location) : ''}</div>
      </div>
      <div class="compare-col-body">
        <div class="compare-row">
          <div class="compare-row-label">Fit Score</div>
          <div class="compare-fit-label">
            <svg viewBox="0 0 60 60" class="compare-fit-ring">
              <circle class="compare-fit-track" cx="30" cy="30" r="24"/>
              <circle class="compare-fit-fill" cx="30" cy="30" r="24"
                stroke-dasharray="${CIRCUMFERENCE}"
                stroke-dashoffset="${CIRCUMFERENCE}"
                data-offset="${dashOffset}"
                style="stroke:${fitColor}"/>
            </svg>
            <div>
              <div class="compare-fit-number" style="color:${fitColor}">${fitScore !== null ? fitScore + '%' : '—'}</div>
              <div class="compare-fit-sub">${fitSub}</div>
            </div>
          </div>
        </div>
        <div class="compare-row">
          <div class="compare-row-label">Stage</div>
          <span class="stage-badge stage-${j.stage}">${STAGE_LABELS[j.stage]}</span>
        </div>
        <div class="compare-row">
          <div class="compare-row-label">Salary</div>
          <div class="compare-row-value">${escHtml(j.salary || '—')}</div>
          ${salaryPct > 0 ? `<div class="compare-salary-bar-wrap"><div class="compare-salary-bar" data-pct="${salaryPct}"></div></div>` : ''}
        </div>
        <div class="compare-row">
          <div class="compare-row-label">Work Type</div>
          <div class="compare-row-value">${escHtml(j.workType || '—')}</div>
        </div>
        ${hybridDaysLabel(j) ? `<div class="compare-row">
          <div class="compare-row-label">In-office Days</div>
          <div class="compare-row-value">${escHtml(hybridDaysLabel(j))}</div>
        </div>` : ''}
        ${jobDurationLabel(j) ? `<div class="compare-row">
          <div class="compare-row-label">Duration</div>
          <div class="compare-row-value">${escHtml(jobDurationLabel(j))}</div>
        </div>` : ''}
        <div class="compare-row">
          <div class="compare-row-label">Seniority</div>
          <div class="compare-row-value">${escHtml(j.seniority || '—')}</div>
        </div>
        <div class="compare-row">
          <div class="compare-row-label">Matched Skills <span style="color:var(--green)">(${(j.matched||[]).length})</span></div>
          <div class="compare-skill-list">
            ${(j.matched || []).slice(0, 8).map((s, si) => `<span class="skill-badge green skill-pop" style="animation-delay:${si * 45}ms">${s}</span>`).join('')}
            ${(j.matched||[]).length > 8 ? `<span style="font-size:11px;color:var(--text-muted)">+${(j.matched||[]).length - 8} more</span>` : ''}
          </div>
        </div>
        <div class="compare-row">
          <div class="compare-row-label">Skill Gaps <span style="color:var(--red)">(${(j.missing||[]).length})</span></div>
          <div class="compare-skill-list">
            ${(j.missing || []).slice(0, 8).map((s, si) => `<span class="skill-badge red skill-pop" style="animation-delay:${(si + 8) * 45}ms">${s}</span>`).join('')}
            ${(j.missing||[]).length > 8 ? `<span style="font-size:11px;color:var(--text-muted)">+${(j.missing||[]).length - 8} more</span>` : ''}
          </div>
        </div>
        ${parsedBenefits.length ? `<div class="compare-row">
          <div class="compare-row-label">Benefits</div>
          <div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:4px">
            ${parsedBenefits.map(b => `<span class="benefit-chip">${escHtml(b)}</span>`).join('')}
          </div>
        </div>` : ''}
      </div>
    </div>`;
  }).join('');

  // Stagger column entrance
  grid.querySelectorAll('.compare-col').forEach((col, i) => {
    col.style.opacity = '0';
    col.style.animationDelay = `${i * 90}ms`;
    col.classList.add('compare-col-enter');
    col.addEventListener('animationend', () => {
      col.style.opacity = '';
      col.classList.remove('compare-col-enter');
      col.style.animationDelay = '';
    }, {
      once: true
    });
  });

  // Animate fit ring arcs + salary bars after paint
  requestAnimationFrame(() => {
    grid.querySelectorAll('.compare-fit-fill').forEach(arc => {
      arc.style.strokeDashoffset = arc.dataset.offset;
    });
    grid.querySelectorAll('.compare-salary-bar').forEach(bar => {
      bar.style.width = bar.dataset.pct + '%';
    });
  });
}
