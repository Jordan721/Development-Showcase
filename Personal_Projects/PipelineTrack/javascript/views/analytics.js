/*
 * Period-filtered metrics, charts, and drill-down lists for tracked jobs.
 * Chart selection opens the matching job set through the shared results dialog.
 */

'use strict';

/* ══════════════════════════════════════════════════════════
   ANALYTICS VIEW
   ══════════════════════════════════════════════════════════ */
let anPeriod = 'all';
let anTimeGranularity = 'weekly';

function getJobsForPeriod(period) {
  const now = new Date();
  return state.jobs.filter(j => {
    const d = new Date(j.dateAdded);
    if (period === 'week') {
      const start = new Date(now);
      start.setDate(now.getDate() - now.getDay());
      start.setHours(0, 0, 0, 0);
      return d >= start;
    }
    if (period === 'month') return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    if (period === 'year') return d.getFullYear() === now.getFullYear();
    return true;
  });
}

/* ── Animation helpers ─────────────────────────────────── */

// Apply the target widths used by the analytics comparison bars.
function _animateBars(container) {
  const applySizes = () => {
    container.querySelectorAll('[data-aw]').forEach(el => {
      el.style.width = el.dataset.aw + '%';
    });
  };
  if (compactWorkspace.matches) applySizes();
  else requestAnimationFrame(() => requestAnimationFrame(applySizes));
}

/* ── Renderers ─────────────────────────────────────────── */

function analyticsMotionEnabled() {
  const root = document.documentElement;
  return root.getAttribute('data-motion') !== 'reduce' && !root.classList.contains('theme-motion-off') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function animateAnalyticsCharts(container) {
  if (!container) return;
  if (!analyticsMotionEnabled()) return;
  const duration = 1800;
  container.querySelectorAll('.an-trend polyline').forEach(line => {
    line.animate([
      { strokeDasharray: '1 1', strokeDashoffset: 1 },
      { strokeDasharray: '1 1', strokeDashoffset: 0 }
    ], { duration, easing: 'linear' });
  });
  const points = container.querySelectorAll('.an-trend svg circle');
  points.forEach((point, i) => {
    const delay = points.length > 1 ? i / (points.length - 1) * duration : 0;
    point.animate([{ opacity: 0, r: '1px' }, { opacity: 1, r: '6px' }, { opacity: 1, r: '4px' }], {
      duration: 350, delay, fill: 'backwards', easing: 'ease-out'
    });
  });
  // Keep each arc at its final position and reveal it as the sweep reaches it.
  const circumference = 2 * Math.PI * 70;
  container.querySelectorAll('.an-pipeline-ring circle[stroke-dasharray]').forEach(arc => {
    const length = parseFloat(arc.getAttribute('stroke-dasharray'));
    const offset = Math.abs(parseFloat(arc.getAttribute('stroke-dashoffset')) || 0);
    arc.animate([
      { strokeDasharray: `0 ${circumference}` },
      { strokeDasharray: `${length} ${circumference}` }
    ], { duration: Math.max(1, length / circumference * duration), delay: offset / circumference * duration, fill: 'backwards', easing: 'linear' });
  });
}

function animateAnalyticsEntrance(view) {
  if (!analyticsMotionEnabled()) return;
  view.querySelectorAll('[data-an-count]').forEach(el => {
    const suffix = el.dataset.anSuffix || '';
    const value = Number(el.dataset.anCount);
    if (compactWorkspace.matches) el.textContent = Math.round(value) + suffix;
    else animateCountUp(el, value, suffix, 650);
  });
  const cards = view.querySelectorAll('.an-spotlight, .an-metric, .dash-card');
  cards.forEach((card, i) => {
    card.style.setProperty('--an-delay', `${Math.min(i * 45, 270)}ms`);
    card.classList.remove('an-reveal');
  });
  // Restart the group together when the selected date range changes.
  void view.offsetWidth;
  cards.forEach(card => card.classList.add('an-reveal'));
  animateAnalyticsCharts(view);
}

/* Keep saved jobs separate from submitted jobs when calculating progression and response metrics. */
function renderAnalyticsKPIs(jobs) {
  const el = document.getElementById('an-kpi-strip');
  if (!el) return;
  const submitted = jobs.filter(j => j.stage !== 'saved');
  const progressed = jobs.filter(j => ['screening', 'interview', 'offer'].includes(j.stage));
  const interviews = jobs.filter(j => ['interview', 'offer'].includes(j.stage));
  const offers = jobs.filter(j => j.stage === 'offer');
  const declined = jobs.filter(j => j.stage === 'declined');
  const scored = jobs.filter(j => j.fitScore != null && Number.isFinite(Number(j.fitScore)));
  const average = scored.length ? Math.round(scored.reduce((sum, j) => sum + Number(j.fitScore), 0) / scored.length) : null;
  const metrics = [
    { label: 'Submitted', value: submitted.length, detail: 'Beyond the saved stage', color: 'var(--accent)', jobs: submitted },
    { label: 'Interviews', value: interviews.length, detail: 'Interview or offer stage', color: 'var(--an-lilac)', jobs: interviews },
    { label: 'Offers', value: offers.length, detail: 'Opportunities to celebrate', color: 'var(--an-lime)', jobs: offers },
    { label: 'Progress rate', value: submitted.length ? Math.round(progressed.length / submitted.length * 100) : null, suffix: '%', detail: 'Screening, interview, or offer', color: 'var(--an-blue)', jobs: progressed },
    { label: 'Average fit', value: average, suffix: '%', detail: scored.length + ' scored opportunities', color: 'var(--an-lilac)', jobs: scored },
    { label: 'Not selected', value: declined.length, detail: 'Part of the process', color: 'var(--red)', jobs: declined }
  ];
  el.innerHTML = metrics.map((metric, i) => `<button type="button" class="an-metric" data-metric="${i}" style="--metric-color:${metric.color}" aria-label="${metric.label}: ${metric.value == null ? 'No data' : metric.value + (metric.suffix || '')}. Explore matching jobs."><span class="an-metric-label"><i aria-hidden="true"></i>${metric.label}</span><strong${metric.value == null ? '' : ` data-an-count="${metric.value}" data-an-suffix="${metric.suffix || ''}"`}>${metric.value == null ? '—' : metric.value + (metric.suffix || '')}</strong><small>${metric.detail}</small></button>`).join('');
  el.querySelectorAll('[data-metric]').forEach(button => {
    button.onclick = () => {
      const metric = metrics[Number(button.dataset.metric)];
      openFilterModal(metric.label, metric.jobs.length + ' matching opportunities', metric.jobs);
    };
  });
}

// Shared category charts with keyboard-accessible drill-down buttons.
/* Share one segment renderer between bars and columns; each segment links to its matching job set. */
function renderAnalyticsComposition(el, segments, total, caption, onSelect, columns = false) {
  const palette = ['var(--accent)', 'var(--purple, #a78bfa)', 'var(--yellow)', 'var(--green)', 'var(--red)', 'var(--orange, #fb923c)'];
  const max = Math.max(1, ...segments.map(segment => segment.count));
  el.innerHTML = `<div class="an-distribution-summary">${total} ${escHtml(caption)}</div><div class="${columns ? 'an-distribution-columns' : 'an-distribution-bars'}">${segments.map((segment, i) => {
    const percent = total ? Math.round(segment.count / total * 100) : 0;
    const size = columns ? segment.count / max * 100 : total ? segment.count / total * 100 : 0;
    return `<button type="button" class="an-distribution-item" data-segment="${i}" style="--segment-color:${segment.color || palette[i % palette.length]};--segment-size:${size}%" aria-label="${escHtml(segment.label)}: ${segment.count} jobs (${percent}%). Show matching jobs."><span class="an-distribution-label">${escHtml(segment.label)}</span><span class="an-distribution-value"><strong>${segment.count}</strong><span>${percent}%</span></span><span class="an-distribution-track" aria-hidden="true"><span class="an-distribution-fill"></span></span></button>`;
  }).join('')}</div>`;
  el.querySelectorAll('[data-segment]').forEach(button => {
    button.onclick = () => onSelect(segments[Number(button.dataset.segment)]);
  });
}

function renderAnalyticsFunnel(jobs) {
  const el = document.getElementById('an-funnel');
  if (!el) return;
  const stages = ['saved', 'applied', 'screening', 'interview', 'offer', 'declined', 'withdrew'];
  const colors = ['var(--text-muted)', 'var(--accent)', 'var(--an-lilac)', 'var(--an-blue)', 'var(--green)', 'var(--red)', 'var(--yellow)'];
  const segments = stages.map((stage, i) => ({ stage, count: jobs.filter(j => j.stage === stage).length, color: colors[i] }));
  // Preserve visibility of any imported stage not in the standard stage list.
  const other = jobs.filter(j => !stages.includes(j.stage));
  if (other.length) segments.push({ stage: 'other', count: other.length, color: 'var(--text-muted)' });
  const circumference = 2 * Math.PI * 70;
  let offset = 0;
  const arcs = segments.filter(segment => segment.count).map(segment => {
    const length = jobs.length ? segment.count / jobs.length * circumference : 0;
    const arc = `<circle cx="90" cy="90" r="70" fill="none" stroke="${segment.color}" stroke-width="14" stroke-dasharray="${length} ${circumference}" stroke-dashoffset="${-offset}"><title>${escHtml(STAGE_LABELS[segment.stage] || 'Other')}: ${segment.count}</title></circle>`;
    offset += length;
    return arc;
  }).join('');
  el.innerHTML = `<div class="an-pipeline-visual"><div class="an-pipeline-ring"><svg viewBox="0 0 180 180" role="img" aria-label="Pipeline by current stage. ${jobs.length} tracked opportunities."><circle cx="90" cy="90" r="70" fill="none" stroke="var(--border)" stroke-width="14"/>${arcs}</svg><div class="an-pipeline-center"><strong>${jobs.length}</strong><span>opportunities</span></div></div></div><div class="an-stage-legend">${segments.map(segment => `<button type="button" class="an-stage-item" data-stage="${segment.stage}" style="--stage-color:${segment.color}"><i aria-hidden="true"></i><span>${escHtml(STAGE_LABELS[segment.stage] || 'Other')}</span><strong>${segment.count}</strong></button>`).join('')}</div>`;
  el.querySelectorAll('[data-stage]').forEach(button => {
    button.onclick = () => {
      const matched = button.dataset.stage === 'other' ? other : jobs.filter(j => j.stage === button.dataset.stage);
      openFilterModal('Stage: ' + (STAGE_LABELS[button.dataset.stage] || 'Other'), matched.length + ' opportunities', matched);
    };
  });
}

function renderAnalyticsResponseRate(jobs) {
  const el = document.getElementById('an-response-rate');
  if (!el) return;
  const applied = jobs.filter(j => j.stage !== 'saved').length;
  const stages = ['screening', 'interview', 'offer', 'declined', 'withdrew'];
  const labels = {
    screening: 'Screening',
    interview: 'Interview',
    offer: 'Offer',
    declined: 'Not Selected',
    withdrew: 'Declined'
  };
  const colorClasses = {
    screening: 'fill-purple',
    interview: 'fill-yellow',
    offer: 'fill-green',
    declined: 'fill-red',
    withdrew: 'fill-orange'
  };
  if (applied === 0) {
    el.innerHTML = '<p class="empty-msg">No applications yet.</p>';
    return;
  }
  el.innerHTML = stages.map(s => {
    const count = jobs.filter(j => j.stage === s).length;
    const pct = Math.round((count / applied) * 100);
    return `<button type="button" class="an-bar-row an-bar-row-clickable" data-stage="${s}" title="View ${count} job${count !== 1 ? 's' : ''}">
      <div class="an-bar-label">${labels[s]}</div>
      <div class="an-bar-track"><div class="an-bar-fill ${colorClasses[s]}" style="width:0" data-aw="${pct}"></div></div>
      <div class="an-bar-count">${pct}%<small>${count} jobs</small></div>
    </button>`;
  }).join('') + `<div class="an-chart-caption">Shares of ${applied} opportunities beyond the saved stage. These are current stages, not historical conversion rates.</div>`;
  _animateBars(el);

  el.querySelectorAll('.an-bar-row-clickable[data-stage]').forEach(row => {
    row.addEventListener('click', () => {
      const stage = row.dataset.stage;
      const matched = jobs.filter(j => j.stage === stage);
      openFilterModal(`Stage: ${STAGE_LABELS[stage]}`, `${matched.length} job${matched.length !== 1 ? 's' : ''}`, matched);
    });
  });
}

function renderAnalyticsOverTime(jobs, granularity) {
  const el = document.getElementById('an-over-time');
  if (!el) return;
  const now = new Date();
  let buckets = [];
  if (granularity === 'weekly') {
    for (let i = 7; i >= 0; i--) {
      const start = new Date(now);
      start.setDate(now.getDate() - now.getDay() - i * 7);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      const count = jobs.filter(j => {
        const d = new Date(j.dateAdded);
        return d >= start && d <= end;
      }).length;
      buckets.push({
        label: (start.getMonth() + 1) + '/' + start.getDate(),
        count,
        start: start.getTime(),
        end: end.getTime()
      });
    }
  } else {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999);
      const count = jobs.filter(j => {
        const jd = new Date(j.dateAdded);
        return jd.getFullYear() === d.getFullYear() && jd.getMonth() === d.getMonth();
      }).length;
      buckets.push({
        label: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()],
        count,
        start: d.getTime(),
        end: end.getTime()
      });
    }
  }
  const maxCount = Math.max(...buckets.map(b => b.count), 1);
  const points = buckets.map((b, i) => ({
    x: 32 + i * 636 / (buckets.length - 1),
    y: 190 - b.count / maxCount * 160
  }));
  const line = points.map(p => `${p.x},${p.y}`).join(' ');
  const total = buckets.reduce((sum, b) => sum + b.count, 0);
  el.innerHTML = `<div class="an-trend-summary"><strong>${total}<span> opportunities added</span></strong><span>Last ${buckets.length} ${granularity === 'weekly' ? 'weeks' : 'months'}</span></div><div class="an-trend"><svg viewBox="0 0 700 220" role="img" aria-label="Opportunities added over time"><defs><linearGradient id="an-trend-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent)" stop-opacity=".3"/><stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>${[0, 0.5, 1].map(f => `<line x1="32" x2="668" y1="${190 - f * 160}" y2="${190 - f * 160}" class="an-trend-grid"/><text x="4" y="${194 - f * 160}" class="an-trend-axis">${Math.round(maxCount * f)}</text>`).join('')}<polygon points="32,190 ${line} 668,190" fill="url(#an-trend-gradient)"/><polyline pathLength="1" points="${line}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${points.map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="var(--surface)" stroke="var(--accent)" stroke-width="2"><title>${buckets[i].label}: ${buckets[i].count} jobs</title></circle>`).join('')}</svg><div class="an-trend-periods">${buckets.map(b => `<button type="button" class="an-col-click" data-start="${b.start}" data-end="${b.end}" data-label="${b.label}" aria-label="${b.label}: ${b.count} opportunities. View jobs."><strong>${b.count}</strong><span>${b.label}</span></button>`).join('')}</div></div>`;

  el.querySelectorAll('.an-col-click').forEach(col => {
    col.addEventListener('click', () => {
      const start = new Date(+col.dataset.start);
      const end = new Date(+col.dataset.end);
      const matched = jobs.filter(j => {
        const d = new Date(j.dateAdded);
        return d >= start && d <= end;
      });
      openFilterModal(`Added: ${col.dataset.label}`, `${matched.length} job${matched.length !== 1 ? 's' : ''}`, matched);
    });
  });
}

function renderAnalyticsTopCompanies(jobs) {
  const el = document.getElementById('an-top-companies');
  if (!el) return;
  const counts = new Map();
  jobs.forEach(job => {
    const company = job.company || 'Unknown';
    counts.set(company, (counts.get(company) || 0) + 1);
  });
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!sorted.length) {
    el.innerHTML = '<p class="empty-msg">Your company shortlist starts here. Add an opportunity to see who is on your radar.</p>';
    return;
  }
  const colors = ['var(--accent)', 'var(--an-lilac)', 'var(--an-blue)', 'var(--yellow)', 'var(--green)'];
  el.innerHTML = '<div class="an-company-list">' + sorted.map(([company, count], i) => `<button type="button" class="an-company" data-company="${i}" style="--company-color:${colors[i]};--company-width:${count / sorted[0][1] * 100}%" aria-label="${escHtml(company)}: ${count} opportunities. Show jobs."><span class="an-company-avatar" aria-hidden="true">${escHtml(company.slice(0, 2).toUpperCase())}</span><span class="an-company-name">${escHtml(company)}<span class="an-company-track" aria-hidden="true"><i></i></span></span><span class="an-company-count">${count}</span></button>`).join('') + '</div>';
  el.querySelectorAll('[data-company]').forEach(button => {
    button.onclick = () => {
      const company = sorted[Number(button.dataset.company)][0];
      const matched = jobs.filter(job => (job.company || 'Unknown') === company);
      openFilterModal(company, matched.length + ' opportunities', matched);
    };
  });
}

function renderAnalyticsSkillGaps(jobs) {
  const el = document.getElementById('an-skill-gaps');
  if (!el) return;
  const counts = {};
  jobs.forEach(j => (j.missing || []).forEach(s => {
    counts[s] = (counts[s] || 0) + 1;
  }));
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (sorted.length === 0) {
    el.innerHTML = '<p class="empty-msg">No skill gap data. Add job descriptions to see gaps.</p>';
    return;
  }
  const max = sorted[0][1];
  el.innerHTML = sorted.map(([skill, count]) => `<button type="button" class="an-bar-row an-bar-row-clickable" data-skill="${escHtml(skill)}" title="View ${count} job${count !== 1 ? 's' : ''} missing ${escHtml(skill)}">
    <div class="an-bar-label">${escHtml(skill)}</div>
    <div class="an-bar-track"><div class="an-bar-fill fill-red" style="width:0" data-aw="${Math.round((count/max)*100)}"></div></div>
    <div class="an-bar-count">${count}</div>
  </button>`).join('');
  el.querySelectorAll('.an-bar-row-clickable').forEach(row => {
    row.addEventListener('click', () => {
      const skill = row.dataset.skill;
      const matched = jobs.filter(j => (j.missing || []).includes(skill));
      openFilterModal(`Skill Gap: ${skill}`, `${matched.length} job${matched.length !== 1 ? 's' : ''} missing this skill`, matched);
    });
  });
  _animateBars(el);
}

function renderAnalyticsFitDistribution(jobs) {
  const el = document.getElementById('an-fit-dist');
  if (!el) return;
  const scored = jobs.filter(j => j.fitScore !== null && j.fitScore !== undefined);
  if (scored.length === 0) {
    el.innerHTML = '<p class="empty-msg">No fit score data yet.</p>';
    return;
  }
  const buckets = [{
      label: '76–100%',
      min: 76,
      max: 100,
      cls: 'fill-green'
    },
    {
      label: '51–75%',
      min: 51,
      max: 75,
      cls: ''
    },
    {
      label: '26–50%',
      min: 26,
      max: 50,
      cls: 'fill-yellow'
    },
    {
      label: '0–25%',
      min: 0,
      max: 25,
      cls: 'fill-red'
    },
  ];
  buckets.reverse();
  const counts = buckets.map(b => scored.filter(j => j.fitScore >= b.min && j.fitScore <= b.max).length);
  const colors = ['var(--red)', 'var(--yellow)', 'var(--accent)', 'var(--green)'];
  renderAnalyticsComposition(el, buckets.map((b, i) => ({
    ...b,
    count: counts[i],
    color: colors[i]
  })), counts.reduce((sum, count) => sum + count, 0), 'scored jobs', segment => {
    const matched = scored.filter(j => j.fitScore >= segment.min && j.fitScore <= segment.max);
    openFilterModal(`Fit Score: ${segment.label}`, `${matched.length} jobs`, matched);
  }, true);
  const average = Math.round(scored.reduce((sum, job) => sum + Number(job.fitScore), 0) / scored.length);
  el.insertAdjacentHTML('afterbegin', `<div class="an-fit-insight"><strong>${average}%</strong><span>average skill fit<br>across ${scored.length} scored opportunities</span></div>`);
}

function renderAnalyticsBreakdown(elId, jobs, field) {
  const el = document.getElementById(elId);
  if (!el) return;
  const counts = {};
  jobs.forEach(j => {
    const v = j[field] || 'Unknown';
    counts[v] = (counts[v] || 0) + 1;
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (sorted.length === 0) {
    el.innerHTML = '<p class="empty-msg">No data yet.</p>';
    return;
  }
  renderAnalyticsComposition(el, sorted.map(([label, count]) => ({
    label,
    count
  })), jobs.length, 'tracked jobs', segment => {
    openAnalyticsFilterModal(field, segment.label, jobs);
  });
}

// Shared drill-down modal — used by analytics + dashboard
/* Reuse the results dialog for chart drill-downs without changing the main board filters. */
function openFilterModal(title, subtitle, matchedJobs) {
  document.getElementById('an-filter-modal-title').textContent = title;
  document.getElementById('an-filter-modal-sub').textContent = subtitle;
  const searchEl = document.getElementById('an-filter-modal-search');
  const clearEl = document.getElementById('an-filter-modal-clear');
  searchEl.value = '';
  const listEl = document.getElementById('an-filter-modal-jobs');
  const renderResults = () => {
    const query = searchEl.value.trim().toLowerCase();
    const results = matchedJobs.filter(job => !query || [job.role, job.company, jobLocationText(job)].some(value => String(value || '').toLowerCase().includes(query)));
    clearEl.hidden = searchEl.value.length === 0;
    document.getElementById('an-filter-modal-count').textContent = query ?
      `${results.length} of ${matchedJobs.length} matching jobs` :
      `${matchedJobs.length} matching job${matchedJobs.length === 1 ? '' : 's'}`;
    if (results.length === 0) {
      listEl.innerHTML = query ?
        '<div class="filter-modal-empty"><span aria-hidden="true">&#8981;</span><strong>No search results</strong><p>Try another role, company, or location, or clear your search.</p></div>' :
        '<div class="filter-modal-empty"><span aria-hidden="true">&#8981;</span><strong>No matching jobs yet</strong><p>Jobs that match this insight will appear here.</p></div>';
    } else {
      listEl.innerHTML = results.map(job => {
        const cls = fitBadgeClass(job.fitScore);
        const lbl = fitBadgeLabel(job.fitScore);
        return `<button type="button" class="filter-modal-job" data-job-id="${escHtml(job.id)}">
          <span class="filter-modal-avatar" aria-hidden="true">${escHtml((job.company || '?').trim().slice(0, 2).toUpperCase())}</span>
          <span class="day-modal-job-info">
            <span class="day-modal-job-role">${jobDepartmentBadge(job, true)} ${escHtml(job.role)}</span>
            <span class="day-modal-job-company">${escHtml(job.company)}${job.location ? ' &middot; ' + escHtml(job.location) : ''}</span>
          </span>
          <span class="day-modal-job-badges">
            <span class="stage-badge stage-${escHtml(job.stage)}">${escHtml(STAGE_LABELS[job.stage] || job.stage)}</span>
            <span class="fit-badge ${cls}">${lbl}</span>
          </span>
          <span class="filter-modal-arrow" aria-hidden="true">&rarr;</span>
        </button>`;
      }).join('');

      listEl.querySelectorAll('.filter-modal-job').forEach(item => {
        item.addEventListener('click', () => {
          closeModal('modal-an-filter');
          openJobDetail(item.dataset.jobId, results.map(job => job.id));
        });
      });
    }

  };
  searchEl.oninput = renderResults;
  clearEl.onclick = () => {
    searchEl.value = '';
    renderResults();
    searchEl.focus();
  };
  renderResults();
  openModal('modal-an-filter');
}

function openAnalyticsFilterModal(field, val, jobs) {
  const fieldLabels = {
    workType: 'Work Type',
    jobType: 'Job Type',
    seniority: 'Seniority'
  };
  const matched = jobs.filter(j => (j[field] || 'Unknown') === val);
  openFilterModal(
    `${fieldLabels[field] || field}: ${val}`,
    `${matched.length} job${matched.length !== 1 ? 's' : ''}`,
    matched
  );
}

function wireAnalyticsControls() {
  document.querySelectorAll('.an-tab').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.anPeriod === anPeriod));
    btn.onclick = () => {
      document.querySelectorAll('.an-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      anPeriod = btn.dataset.anPeriod;
      renderAnalytics();
    };
  });
  document.querySelectorAll('.an-time-btn').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.time === anTimeGranularity));
    btn.onclick = () => {
      document.querySelectorAll('.an-time-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      anTimeGranularity = btn.dataset.time;
      document.querySelectorAll('.an-time-btn').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      renderAnalyticsOverTime(getJobsForPeriod(anPeriod), anTimeGranularity);
      animateAnalyticsCharts(document.getElementById('an-over-time'));
    };
  });
}

// Saved copies take precedence over editable vault links when identifying a resume.
function resumePerformance(jobs) {
  const groups = new Map();
  jobs.forEach(job => {
    const stages = new Set([job.stage, ...(job.stageHistory || []).filter(h => h && !h.observed).map(h => h.stage)]);
    const submitted = Boolean(job.dateApplied) || ['applied', 'screening', 'interview', 'offer', 'declined', 'ghosted'].some(stage => stages.has(stage));
    if (!submitted) return;
    const copy = job.resumeSnapshot;
    const version = String(job.resumeVersion || '').trim();
    const name = copy?.name || job.resumeFileName || 'Unnamed resume';
    const identity = copy?.dataUrl ? ['copy', copy.dataUrl] : job.resumeVaultId ? ['link', job.resumeVaultId] : job.resumeFileName || version ? ['label', job.resumeFileName || '', version] : ['unknown'];
    const key = JSON.stringify(identity);
    if (!groups.has(key)) groups.set(key, {
      name: identity[0] === 'unknown' ? 'Resume not recorded' : name,
      versions: new Set(), verified: identity[0] === 'copy', jobs: [], responses: [], interviews: [], offers: []
    });
    const row = groups.get(key);
    if (version) row.versions.add(version);
    row.jobs.push(job);
    if (['screening', 'interview', 'offer', 'declined'].some(stage => stages.has(stage))) row.responses.push(job);
    if (stages.has('interview') || stages.has('offer')) row.interviews.push(job);
    if (stages.has('offer')) row.offers.push(job);
  });
  return [...groups.values()].sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name));
}

function renderResumePerformance(jobs) {
  const root = document.getElementById('an-resume-performance');
  if (!root) return;
  const rows = resumePerformance(jobs);
  const applications = rows.reduce((sum, row) => sum + row.jobs.length, 0);
  const labels = { jobs: 'Applications', responses: 'Responses', interviews: 'Interviews', offers: 'Offers' };
  root.innerHTML = `<header class="resume-performance-heading"><div><span class="an-eyebrow">YOUR DOCUMENTS IN ACTION</span><h2>Resume performance</h2><p>See where each resume takes you.</p></div><div class="resume-performance-total"><strong>${applications}</strong><span>applications across ${rows.length} resume group${rows.length === 1 ? '' : 's'}</span></div></header>
    ${rows.length ? `<div class="resume-performance-grid">${rows.map((row, index) => `<article class="resume-performance-card" aria-label="${escHtml(row.name)}">
      <div class="resume-performance-document"><span class="resume-document-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg></span><div><h3>${escHtml(row.name)}</h3><span class="resume-performance-version">${row.versions.size ? escHtml([...row.versions].join(' · ')) : 'No version label'}</span></div></div>
      <div class="resume-performance-tags"><span class="resume-copy-tag${row.verified ? ' is-saved' : ''}">${row.verified ? 'Saved application copy' : 'No saved copy'}</span>${row.jobs.length < 10 ? '<span class="resume-sample-tag">Small sample</span>' : ''}</div>
      <div class="resume-performance-metrics">${Object.keys(labels).map(metric => {
        const count = row[metric].length;
        const percent = Math.round(count / row.jobs.length * 100);
        return `<button type="button" class="resume-performance-metric resume-metric-${metric}" data-resume-result="${index}:${metric}" aria-label="${escHtml(row.name)}: ${labels[metric]}, ${count} of ${row.jobs.length}. View jobs"><span class="resume-metric-label">${labels[metric]} <span aria-hidden="true">↗</span></span><strong>${metric === 'jobs' ? count : percent + '%'}</strong><span class="resume-metric-detail">${metric === 'jobs' ? 'View applications' : `${count}/${row.jobs.length} (${percent}%)`}</span>${metric !== 'jobs' ? `<span class="resume-metric-track" aria-hidden="true"><i style="width:${percent}%"></i></span>` : ''}</button>`;
      }).join('')}</div></article>`).join('')}</div>` : '<div class="resume-performance-empty"><span class="an-eyebrow">MAKE EVERY VERSION COUNT</span><h3>Your resume story starts with an application.</h3><p>No submitted applications in this period. Choose a resume when saving an application to start tracking its outcomes.</p></div>'}
    <details class="resume-performance-method"><summary>How these results are counted</summary><p>Applications added in the selected period. Responses include recorded screenings, interviews, offers, and employer rejections. Saved copies are grouped by file contents; otherwise grouping uses the recorded vault link or label. Historical outcomes survive later stage changes; older records may undercount.</p><p>These are observed outcomes, not proof a resume caused them. Samples below ten applications are labeled small. Different roles affect comparisons. Linked files and labels do not verify which document was submitted.</p></details>`;
  root.querySelectorAll('[data-resume-result]').forEach(button => {
    button.onclick = () => {
      const [index, metric] = button.dataset.resumeResult.split(':');
      const row = rows[Number(index)];
      openFilterModal(`${row.name}: ${metric === 'jobs' ? 'applications' : metric}`, 'Recorded outcomes for the selected period', row[metric]);
    };
  });
}

function renderAnalytics() {
  const jobs = getJobsForPeriod(anPeriod);
  const summary = document.getElementById('an-summary');
  const active = jobs.filter(j => ['applied', 'screening', 'interview'].includes(j.stage));
  const strong = jobs.filter(j => j.fitScore != null && Number(j.fitScore) >= 75);
  const periodLabels = { all: 'All tracked opportunities', year: 'Added this calendar year', month: 'Added this calendar month', week: 'Added since Sunday' };
  const rangeNote = document.getElementById('an-range-note');
  if (rangeNote) rangeNote.textContent = periodLabels[anPeriod];
  if (summary) {
    summary.innerHTML = jobs.length ?
      `<div><span class="an-eyebrow">YOUR SEARCH IS TAKING SHAPE</span><div class="an-spotlight-value"><strong data-an-count="${active.length}">${active.length}</strong><span>active application${active.length === 1 ? '' : 's'}</span></div></div><div><h2>${active.length ? 'Keep your next chapter moving.' : 'Make room for your next move.'}</h2><p>${strong.length} strong skill match${strong.length === 1 ? '' : 'es'} at 75%+ fit, across ${jobs.length} tracked opportunit${jobs.length === 1 ? 'y' : 'ies'}.</p></div><div class="an-spotlight-footer"><span>Applied · Screening · Interview</span><button type="button" class="an-spotlight-button" id="an-explore-active">View active</button></div>` :
      `<div><span class="an-eyebrow">A FRESH PERSPECTIVE</span><div class="an-spotlight-value"><strong>0</strong><span>opportunities in this period</span></div></div><div><h2>${state.jobs.length ? 'A quieter corner of your search.' : 'Every search starts somewhere.'}</h2><p>${state.jobs.length ? 'Try another date range to see the bigger picture.' : 'Add your first opportunity. Your activity, skills, and progress will find their place here.'}</p></div>`;
    const explore = document.getElementById('an-explore-active');
    if (explore) explore.onclick = () => openFilterModal('Active applications', active.length + ' opportunities', active);
  }
  renderAnalyticsKPIs(jobs);
  renderResumePerformance(jobs);
  renderAnalyticsFunnel(jobs);
  renderAnalyticsResponseRate(jobs);
  renderAnalyticsOverTime(jobs, anTimeGranularity);
  renderAnalyticsTopCompanies(jobs);
  renderAnalyticsSkillGaps(jobs);
  renderAnalyticsFitDistribution(jobs);
  renderAnalyticsBreakdown('an-work-type', jobs, 'workType');
  renderAnalyticsBreakdown('an-job-type', jobs, 'jobType');
  renderAnalyticsBreakdown('an-seniority', jobs, 'seniority');
  wireAnalyticsControls();

  const view = document.getElementById('view-analytics');
  if (view) animateAnalyticsEntrance(view);
}
