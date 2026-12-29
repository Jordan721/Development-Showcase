/*
 * Workspace data model, browser persistence, migrations, and backup import/export.
 * save() records stage changes; load() restores independently stored workspace sections.
 * CSV merges job records, while JSON backups also restore profile and supporting data.
 */

'use strict';

function normalizeContractConversion(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const string = key => typeof source[key] === 'string' ? source[key].trim() : '';
  const result = {
    status: ['potential', 'offered', 'converted', 'not-converting'].includes(source.status) ? source.status : '',
    jobType: ['Full-time', 'Part-time', 'Contract', 'Temporary', 'Freelance', 'Other'].includes(source.jobType) ? source.jobType : '',
    salary: string('salary'),
    date: isContractConversionDate(string('date')) ? string('date') : '',
    notes: string('notes')
  };
  return Object.values(result).some(Boolean) ? result : null;
}

function isContractConversionDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function createApplicationResumeSnapshot(file) {
  if (!file || !['pdf', 'docx', 'txt'].includes(file.fileType) ||
      typeof file.dataUrl !== 'string' || !/^data:[^,]*;base64,[a-z0-9+/=\r\n]+$/i.test(file.dataUrl)) return null;
  return {
    id: typeof file.id === 'string' ? file.id : 'application-resume',
    name: typeof file.name === 'string' ? file.name : 'Resume.' + file.fileType,
    fileType: file.fileType,
    size: Number.isFinite(file.size) ? file.size : 0,
    dataUrl: file.dataUrl,
    capturedAt: new Date().toISOString()
  };
}

function applicationResumeForSave(previous, selected) {
  // Editing notes or renaming a vault file must not replace the submitted copy.
  if (previous?.resumeSnapshot) return previous.resumeSnapshot;
  // Older applications need explicit confirmation before capturing today's file.
  return previous ? null : createApplicationResumeSnapshot(selected);
}

/* ══════════════════════════════════════════════════════════
   STATE
   ══════════════════════════════════════════════════════════ */
const STAGES = ['saved', 'applied', 'screening', 'interview', 'offer', 'declined', 'withdrew', 'ghosted', 'archived'];
let boardPeriod = 'all';
let boardLayout = (() => {
  const v = localStorage.getItem('pt-board-layout');
  return ['columns', 'table', 'timeline', 'map', 'actions'].includes(v) ? v : 'actions';
})();
let boardSearch = '';
let boardFilterStage = '';
let boardFilterWorkType = '';
let boardFilterSeniority = '';
let boardSortTable = 'date-desc';
const boardDueSoonDays = 14;
const STAGE_EMOJIS = {
  saved: '🔖',
  applied: '📨',
  screening: '📞',
  interview: '🤝',
  offer: '🎉',
  declined: '❌',
  withdrew: '🚫',
  ghosted: '👻',
  archived: '📦',
};

const STAGE_LABELS = {
  saved: 'Saved',
  applied: 'Applied',
  screening: 'Screening',
  interview: 'Interview',
  offer: 'Offer',
  declined: 'Not Selected',
  withdrew: 'Declined',
  ghosted: 'Ghosted',
  archived: 'Archived'
};

let state = {
  jobs: [],
  profile: {
    skills: [],
    certifications: [],
    summary: '',
    links: {
      linkedin: '',
      github: '',
      portfolio: ''
    }
  },
  savedCourses: [],
  contacts: [],
  goals: [],
  events: [],
  templates: [],
  resumes: [],
  coverLetters: [],
  activeView: 'dashboard',
  activeJobId: null,
};

/* ══════════════════════════════════════════════════════════
   LOCALSTORAGE
   ══════════════════════════════════════════════════════════ */
// Baselines describe an existing stage; only recorded entries have a known start.
function normalizeStageHistory(value) {
  return (Array.isArray(value) ? value : []).filter(entry =>
    entry && STAGES.includes(entry.stage) && typeof entry.at === 'string' &&
    Number.isFinite(Date.parse(entry.at)) && Date.parse(entry.at) <= Date.now()
  ).map(entry => ({stage: entry.stage, at: new Date(entry.at).toISOString(), observed: entry.observed === true}))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/* Distinguish observed legacy stages from dated transitions so imported history does not inflate activity goals. */
function initializeStageHistory(job, observed = false) {
  job.stageHistory = normalizeStageHistory(job.stageHistory);
  const last = job.stageHistory[job.stageHistory.length - 1];
  if (!last || last.stage !== job.stage) {
    job.stageHistory.push({stage: job.stage, at: new Date().toISOString(), observed});
  }
}

function recordStageChanges() {
  state.jobs.forEach(job => initializeStageHistory(job));
}

function currentStageStartedAt(job) {
  const last = (job.stageHistory || []).slice(-1)[0];
  return last && last.stage === job.stage && !last.observed ? last.at : null;
}

// Lossless storage fallback. Backups remain ordinary JSON; only local storage
// uses this format when the browser cannot fit the uncompressed workspace.
const WORKSPACE_STORAGE_KEYS = ['pt_jobs', 'pt_profile', 'pt_saved_courses',
  'pt_contacts', 'pt_goals', 'pt_events', 'pt_templates', 'pt_resumes', 'pt_cover_letters'];
const STORAGE_PACK_PREFIX = 'PTLZ1:';
// Retain only the latest successfully stored value for each workspace section.
const workspaceStorageCache = new Map();

/* Compress repeated substrings using bounded back-references; the prefix identifies packed storage values. */
function packStorageValue(text) {
  if (text.startsWith(STORAGE_PACK_PREFIX)) return text;
  const positions = new Map();
  const output = [];
  for (let i = 0; i < text.length;) {
    const key = text.slice(i, i + 4);
    const prior = positions.get(key);
    let length = 0;
    if (prior !== undefined && i - prior <= 32768) {
      while (length < 1024 && i + length < text.length && text[prior + length] === text[i + length]) length++;
    }
    const consumed = length >= 4 ? length : 1;
    if (length >= 4) output.push('\x01', String.fromCharCode(i - prior + 32), String.fromCharCode(length + 32));
    else output.push(text[i] === '\x01' ? '\x01\x01' : text[i]);
    for (let j = 0; j < consumed; j++) {
      positions.set(text.slice(i + j, i + j + 4), i + j);
      // Bound memory even for large uploaded files.
      const expired = i + j - 32768;
      if (expired >= 0) {
        const expiredKey = text.slice(expired, expired + 4);
        if (positions.get(expiredKey) === expired) positions.delete(expiredKey);
      }
    }
    i += consumed;
  }
  const packed = STORAGE_PACK_PREFIX + output.join('');
  return packed.length < text.length ? packed : text;
}

function unpackStorageValue(text) {
  if (text === null || !text.startsWith(STORAGE_PACK_PREFIX)) return text;
  const output = [];
  for (let i = STORAGE_PACK_PREFIX.length; i < text.length; i++) {
    if (text[i] !== '\x01') { output.push(text[i]); continue; }
    if (text[i + 1] === '\x01') { output.push('\x01'); i++; continue; }
    const distance = text.charCodeAt(i + 1) - 32;
    const length = text.charCodeAt(i + 2) - 32;
    if (!(distance >= 1 && distance <= output.length && length >= 4 && length <= 1024)) {
      throw new Error('Invalid compressed workspace data');
    }
    for (let j = 0; j < length; j++) output.push(output[output.length - distance]);
    i += 2;
  }
  return output.join('');
}

/* Store resume bytes once. Application metadata stays independent from vault
   names and deletion; backups and the running app still use complete files. */
function readResumeStorageRecords() {
  const records = JSON.parse(unpackStorageValue(localStorage.getItem('pt_resumes')));
  return Array.isArray(records) ? records : [];
}

function storedResumeDocuments(records) {
  return new Map(records.filter(file => file && typeof file._ptDocumentId === 'string' && typeof file.dataUrl === 'string')
    .map(file => [file._ptDocumentId, file.dataUrl]));
}

function readStoredJobs(records) {
  const jobs = JSON.parse(unpackStorageValue(localStorage.getItem('pt_jobs'))) || [];
  if (!Array.isArray(jobs)) return [];
  const needsDocuments = jobs.some(job => typeof job?.resumeSnapshot?._ptResumeDocument === 'string');
  const documents = needsDocuments ? storedResumeDocuments(records || readResumeStorageRecords()) : new Map();
  return jobs.map(job => {
    const snapshot = job?.resumeSnapshot;
    if (!snapshot || (!Object.hasOwn(snapshot, '_ptResumeDocument') && !Object.hasOwn(snapshot, '_ptResumeSnapshot'))) return job;
    const { _ptResumeDocument, _ptResumeSnapshot, ...file } = snapshot;
    const anchor = Number.isInteger(_ptResumeSnapshot) && _ptResumeSnapshot >= 0 ? jobs[_ptResumeSnapshot]?.resumeSnapshot : null;
    const dataUrl = typeof _ptResumeDocument === 'string' ? documents.get(_ptResumeDocument) : anchor?.dataUrl;
    if (typeof dataUrl !== 'string' || !dataUrl) throw new Error('Saved application resume is unavailable');
    return { ...job, resumeSnapshot: { ...file, dataUrl } };
  });
}

function readStoredResumes(records = readResumeStorageRecords()) {
  const documents = storedResumeDocuments(records);
  return records.filter(file => file && file._ptResumeArchive !== true).map(record => {
    const { _ptDocumentId, _ptDocumentRef, _ptResumeArchive, ...file } = record;
    if (typeof _ptDocumentRef === 'string') {
      const dataUrl = documents.get(_ptDocumentRef);
      if (!dataUrl) throw new Error('Saved vault resume is unavailable');
      file.dataUrl = dataUrl;
    }
    return file;
  });
}

function serializeResumeJobs(jobs, documentIds = new Map()) {
  const inlineCopies = new Map();
  return jobs.map((job, index) => {
    const snapshot = job?.resumeSnapshot;
    if (!snapshot || typeof snapshot.dataUrl !== 'string' || !snapshot.dataUrl) return job;
    const documentId = documentIds.get(snapshot.dataUrl);
    if (documentId) return { ...job, resumeSnapshot: { ...snapshot, dataUrl: '', _ptResumeDocument: documentId } };
    if (inlineCopies.has(snapshot.dataUrl)) {
      return { ...job, resumeSnapshot: { ...snapshot, dataUrl: '', _ptResumeSnapshot: inlineCopies.get(snapshot.dataUrl) } };
    }
    inlineCopies.set(snapshot.dataUrl, index);
    return job;
  });
}

function prepareResumeStorage() {
  const records = readResumeStorageRecords();
  const documents = storedResumeDocuments(records);
  const documentIds = new Map([...documents].map(([id, bytes]) => [bytes, id]));
  const vaultBytes = new Set(state.resumes.map(file => file.dataUrl).filter(Boolean));
  let sequence = 0;
  state.jobs.forEach(job => {
    const bytes = job.resumeSnapshot?.dataUrl;
    if (!bytes || !vaultBytes.has(bytes) || documentIds.has(bytes)) return;
    let id;
    do { id = 'resume-document-' + ++sequence; } while (documents.has(id));
    documentIds.set(bytes, id);
    documents.set(id, bytes);
  });
  const jobs = serializeResumeJobs(state.jobs, documentIds);
  const currentRefs = new Set(jobs.map(job => job.resumeSnapshot?._ptResumeDocument).filter(Boolean));
  const required = new Set(currentRefs);
  // Keep documents used by the previous job record until its replacement has
  // committed. A failed save must leave the previous application copy readable.
  const previousJobs = JSON.parse(unpackStorageValue(localStorage.getItem('pt_jobs'))) || [];
  if (Array.isArray(previousJobs)) previousJobs.forEach(job => {
    const id = job?.resumeSnapshot?._ptResumeDocument;
    if (id) required.add(id);
  });
  const written = new Set();
  const resumes = state.resumes.map(file => {
    const id = documentIds.get(file.dataUrl);
    if (!id || !required.has(id)) return file;
    if (written.has(id)) return { ...file, dataUrl: '', _ptDocumentRef: id };
    written.add(id);
    return { ...file, _ptDocumentId: id };
  });
  required.forEach(id => {
    if (written.has(id)) return;
    const dataUrl = documents.get(id);
    if (!dataUrl) throw new Error('Cannot discard an application resume that is still referenced');
    resumes.push({ _ptResumeArchive: true, _ptDocumentId: id, dataUrl });
  });
  return { jobs, resumes, currentRefs };
}

function compactStoredResumeCopies() {
  // Compact the already-saved jobs first if migration itself needs headroom.
  // This never commits the open form or deletes a document.
  const existing = unpackStorageValue(localStorage.getItem('pt_jobs'));
  if (!existing) return false;
  const compact = JSON.stringify(serializeResumeJobs(readStoredJobs()));
  if (compact.length >= existing.length) return false;
  writeWorkspaceStorage('pt_jobs', compact);
  return true;
}

/* Check both the cached value and current browser storage before skipping a write, including changes from other tabs. */
function writeWorkspaceStorage(key, value) {
  // Skip unchanged sections, including large vault files, before compression.
  // Verify the stored value as another tab may have changed it.
  const existing = localStorage.getItem(key);
  const cached = workspaceStorageCache.get(key);
  if (cached?.stored === existing && cached.value === value) return;
  if (existing !== null && (!cached || cached.stored !== existing) && unpackStorageValue(existing) === value) {
    workspaceStorageCache.set(key, { value, stored: existing });
    return;
  }
  // Keep compressed records compressed on subsequent saves.
  const encoded = existing?.startsWith(STORAGE_PACK_PREFIX) ? packStorageValue(value) : value;
  try {
    localStorage.setItem(key, encoded);
    workspaceStorageCache.set(key, { value, stored: encoded });
  } catch (error) {
    if (!_isStorageQuotaError(error)) throw error;
    // Shrink existing records first, without deleting files or changing data.
    for (const storedKey of WORKSPACE_STORAGE_KEYS) {
      const current = localStorage.getItem(storedKey);
      if (!current) continue;
      const packed = packStorageValue(current);
      if (packed.length < current.length) localStorage.setItem(storedKey, packed);
    }
    const packed = packStorageValue(value);
    localStorage.setItem(key, packed);
    workspaceStorageCache.set(key, { value, stored: packed });
  }
}

/* Capture derived stage/goal history before writing each workspace section to its own storage key. */
function save() {
  const beforeSave = WORKSPACE_STORAGE_KEYS.map(key => localStorage.getItem(key));
  recordStageChanges();
  if (typeof recordGoalProgress === 'function') recordGoalProgress(false);
  const resumeStorage = prepareResumeStorage();
  try {
    // Referenced bytes must commit before jobs are allowed to reference them.
    writeWorkspaceStorage('pt_resumes', JSON.stringify(resumeStorage.resumes));
  } catch (error) {
    if (!_isStorageQuotaError(error) || !compactStoredResumeCopies()) throw error;
    writeWorkspaceStorage('pt_resumes', JSON.stringify(resumeStorage.resumes));
  }
  try {
    writeWorkspaceStorage('pt_jobs', JSON.stringify(resumeStorage.jobs));
  } catch (error) {
    // The previous job record is still authoritative. Restore its vault view
    // too when possible, including files replaced during a failed import.
    const previousResumes = beforeSave[WORKSPACE_STORAGE_KEYS.indexOf('pt_resumes')];
    try {
      if (previousResumes === null) localStorage.removeItem('pt_resumes');
      else localStorage.setItem('pt_resumes', previousResumes);
    } catch { /* The new pool also retains every previously referenced file. */ }
    throw error;
  }
  writeWorkspaceStorage('pt_profile', JSON.stringify(state.profile));
  writeWorkspaceStorage('pt_saved_courses', JSON.stringify(state.savedCourses));
  writeWorkspaceStorage('pt_contacts', JSON.stringify(state.contacts));
  writeWorkspaceStorage('pt_goals', JSON.stringify(state.goals));
  writeWorkspaceStorage('pt_events', JSON.stringify(state.events));
  writeWorkspaceStorage('pt_templates', JSON.stringify(state.templates));
  writeWorkspaceStorage('pt_cover_letters', JSON.stringify(state.coverLetters));
  const retainedResumes = resumeStorage.resumes.filter(file => !file._ptResumeArchive || resumeStorage.currentRefs.has(file._ptDocumentId));
  if (retainedResumes.length !== resumeStorage.resumes.length) {
    try { writeWorkspaceStorage('pt_resumes', JSON.stringify(retainedResumes)); }
    catch { /* Orphan cleanup is optional; the committed workspace is intact. */ }
  }
  if (WORKSPACE_STORAGE_KEYS.some((key, index) => localStorage.getItem(key) !== beforeSave[index])) {
    // Reminder metadata must never make a successful workspace save appear to fail.
    try {
      const changes = Math.max(0, Number(localStorage.getItem('pt_backup_changes')) || 0);
      localStorage.setItem('pt_backup_changes', String(changes + 1));
    } catch { /* Workspace data was saved; reminder metadata is optional. */ }
    if (typeof renderBackupHealth === 'function') renderBackupHealth();
  }
}

function inferJobSource(url) {
  const text = String(url || '').trim();
  if (!text) return '';
  try {
    const parsed = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : 'https://' + text.replace(/^\/\//, ''));
    if (!['http:', 'https:'].includes(parsed.protocol)) return 'Other';
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    const sources = [
      ['LinkedIn', ['linkedin.com', 'lnkd.in']],
      ['ZipRecruiter', ['ziprecruiter.com']],
      ['Bandana', ['bandana.com']],
      ['Jobright', ['jobright.ai']],
      ['Indeed', ['indeed.com', 'indeed.ca', 'indeed.co.uk', 'indeed.com.au']],
      ['Glassdoor', ['glassdoor.com', 'glassdoor.ca', 'glassdoor.co.uk']],
      ['Monster', ['monster.com', 'monster.ca', 'monster.co.uk']],
      ['Dice', ['dice.com']],
      ['Wellfound', ['wellfound.com']],
      ['Handshake', ['joinhandshake.com']],
      ['USAJOBS', ['usajobs.gov']],
      ['FlexJobs', ['flexjobs.com']],
      ['We Work Remotely', ['weworkremotely.com']],
      ['Remote OK', ['remoteok.com', 'remoteok.io']],
      ['Remotive', ['remotive.com', 'remotive.io']],
      ['Built In', ['builtin.com']],
      ['Idealist', ['idealist.org']],
      ['HigherEdJobs', ['higheredjobs.com']],
      ['Welcome to the Jungle', ['welcometothejungle.com', 'otta.com']],
      ['Greenhouse', ['greenhouse.io']],
      ['Lever', ['lever.co']],
      ['Ashby', ['ashbyhq.com']],
      ['Workday', ['myworkdayjobs.com']],
      ['SmartRecruiters', ['smartrecruiters.com']],
      ['SimplyHired', ['simplyhired.com']],
      ['CareerBuilder', ['careerbuilder.com']],
      ['Talent.com', ['talent.com']],
      ['Snagajob', ['snagajob.com']],
      ['LinkUp', ['linkup.com']],
      ['Himalayas', ['himalayas.app']],
      ['Working Nomads', ['workingnomads.com', 'workingnomads.co']],
      ['Remote.co', ['remote.co']],
      ['GovernmentJobs', ['governmentjobs.com']],
      ['Robert Half', ['roberthalf.com']]
    ];
    const match = sources.find(([, domains]) => domains.some(domain => host === domain || host.endsWith('.' + domain)));
    return match ? match[0] : 'Other';
  } catch {
    return 'Other';
  }
}

function migrateJobSources() {
  let changed = false;
  state.jobs.forEach(job => {
    if (job.source && !job.sourceInferred) return;
    const detected = inferJobSource(job.url);
    if (job.source !== detected || Boolean(job.sourceInferred) !== Boolean(detected)) {
      job.source = detected;
      job.sourceInferred = Boolean(detected);
      changed = true;
    }
  });
  return changed;
}

function migrateJobSalaryPayPeriods() {
  if (typeof splitSalaryAndPayPeriod !== 'function' || typeof formatSalaryWithPayPeriod !== 'function') return false;

  let changed = false;
  state.jobs = state.jobs.map(job => {
    if (!job || !job.salary) return job;
    const salaryParts = splitSalaryAndPayPeriod(job.salary);
    if (!salaryParts.payPeriodInferred) return job;

    const formattedSalary = formatSalaryWithPayPeriod(salaryParts.salary, salaryParts.payPeriod);
    if (!formattedSalary || formattedSalary === job.salary) return job;

    changed = true;
    return {
      ...job,
      salary: formattedSalary,
      salaryPayPeriodInferred: true
    };
  });

  return changed;
}

/* Restore sections independently so one unreadable storage value does not prevent the rest of the workspace from loading. */
function load() {
  try {
    state.jobs = readStoredJobs();
  } catch {
    state.jobs = [];
  }
  try {
    state.profile = JSON.parse(unpackStorageValue(localStorage.getItem('pt_profile'))) || {
      skills: [],
      certifications: [],
      summary: ''
    };
    // backfill for existing saved data
    if (state.profile.skills && typeof normalizeSkillName === 'function') {
      state.profile.skills = state.profile.skills.map(s => ({
        ...s,
        name: normalizeSkillName(s.name)
      }));
    }
    if (!state.profile.certifications) state.profile.certifications = [];
    if (!state.profile.links) state.profile.links = {
      linkedin: '',
      github: '',
      portfolio: ''
    };
  } catch {
    state.profile = {
      skills: [],
      certifications: [],
      summary: ''
    };
  }
  try {
    state.savedCourses = JSON.parse(unpackStorageValue(localStorage.getItem('pt_saved_courses'))) || [];
  } catch {
    state.savedCourses = [];
  }
  try {
    state.contacts = JSON.parse(unpackStorageValue(localStorage.getItem('pt_contacts'))) || [];
  } catch {
    state.contacts = [];
  }
  try {
    state.goals = JSON.parse(unpackStorageValue(localStorage.getItem('pt_goals'))) || [];
  } catch {
    state.goals = [];
  }
  try {
    state.events = JSON.parse(unpackStorageValue(localStorage.getItem('pt_events'))) || [];
  } catch {
    state.events = [];
  }
  try {
    state.templates = JSON.parse(unpackStorageValue(localStorage.getItem('pt_templates'))) || [];
  } catch {
    state.templates = [];
  }
  try {
    state.resumes = readStoredResumes();
  } catch {
    state.resumes = [];
  }
  try {
    state.coverLetters = JSON.parse(unpackStorageValue(localStorage.getItem('pt_cover_letters'))) || [];
  } catch {
    state.coverLetters = [];
  }

  const previousStageHistories = JSON.stringify((Array.isArray(state.jobs) ? state.jobs : []).map(job => job && job.stageHistory));
  state.jobs = (Array.isArray(state.jobs) ? state.jobs : []).map(_normalizeJob);
  const stageHistoryChanged = previousStageHistories !== JSON.stringify(state.jobs.map(job => job.stageHistory));
  const migratedSalaryPayPeriods = migrateJobSalaryPayPeriods();
  const migratedJobSources = migrateJobSources();
  state.profile = _normalizeProfile(state.profile);
  state.contacts = _normalizeEntityArray(state.contacts);
  state.goals = _normalizeEntityArray(state.goals);
  state.events = _normalizeEntityArray(state.events);
  state.templates = _normalizeEntityArray(state.templates);
  state.resumes = _normalizeEntityArray(state.resumes);
  state.coverLetters = _normalizeEntityArray(state.coverLetters);
  state.savedCourses = Array.isArray(state.savedCourses) ? state.savedCourses : [];
  const hasApplicationResumes = state.jobs.some(job => job.resumeSnapshot?.dataUrl);
  if (migratedSalaryPayPeriods || migratedJobSources || stageHistoryChanged || hasApplicationResumes) {
    try {
      save();
    } catch (error) {
      // Keep the loaded workspace usable so the user can export a backup.
      console.warn('Could not persist startup migrations; loaded data remains available.', error);
      const notice = document.createElement('p');
      notice.className = 'job-tool-hint';
      notice.setAttribute('role', 'status');
      notice.textContent = 'Your workspace is open, but browser storage could not save updates. Export a JSON backup before making changes.';
      document.getElementById('view-dashboard')?.prepend(notice);
    }
  }
}

/* ══════════════════════════════════════════════════════════
   EXPORT / IMPORT
   ══════════════════════════════════════════════════════════ */
function exportData() {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    jobs: state.jobs,
    profile: state.profile,
    savedCourses: state.savedCourses,
    contacts: state.contacts,
    goals: state.goals,
    events: state.events,
    templates: state.templates,
    resumes: state.resumes,
    coverLetters: state.coverLetters,
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: 'application/json'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const filename = 'pipelinetrack-backup-' + new Date().toLocaleDateString('en-CA') + '.json';
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  localStorage.setItem('pt_last_backup', new Date().toISOString());
  localStorage.setItem('pt_backup_changes', '0');
  if (typeof renderBackupHealth === 'function') renderBackupHealth();
  toast('Backup downloaded.', 'success');
  const statusEl = document.getElementById('backup-status');
  if (statusEl) {
    statusEl.textContent = '⬇ Exported: ' + filename;
    statusEl.className = 'import-status success';
  }
}

function exportCSV() {
  const csvCell = v => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n') ? '"' + s.replace(/"/g, '""') + '"' : s;
  };

  const headers = [
    'Role', 'Company', 'Job Source', 'Location', 'Stage', 'Seniority', 'Job Type', 'Duration', 'Work Type', 'In-office Days',
    'Department', 'Salary', 'Date Posted', 'Date Posted Approximate', 'Date Applied', 'Date Added', 'Deadline', 'Fit Score (%)',
    'Role Profile', 'Job Fit Score (%)', 'Posting Quality Score (%)', 'Red Flags', 'Matched Skills', 'Skill Gaps', 'URL', 'Notes', 'Company Notes', 'Benefits', 'Cover Letter', 'Job Description', 'Additional Locations',
    'Conversion Status', 'Conversion Job Type', 'Conversion Salary', 'Conversion Date', 'Conversion Notes'
  ];

  const rows = state.jobs.map(j => [
    j.role,
    j.company,
    j.source || '',
    getJobLocations(j)[0] || '',
    STAGE_LABELS[j.stage] || j.stage,
    j.seniority,
    j.jobType,
    j.duration,
    j.workType,
    j.hybridDays,
    j.department,
    j.salary,
    j.datePosted,
    j.datePostedApproximate === true,
    j.dateApplied || '',
    j.dateAdded ? j.dateAdded.slice(0, 10) : '',
    j.deadline || '',
    j.fitScore !== null && j.fitScore !== undefined ? j.fitScore : '',
    j.roleProfile || '',
    j.jobFitScore !== null && j.jobFitScore !== undefined ? j.jobFitScore : '',
    j.jobQualityScore !== null && j.jobQualityScore !== undefined ? j.jobQualityScore : '',
    (j.redFlags || []).join('; '),
    (j.matched || []).join('; '),
    (j.missing || []).join('; '),
    j.url,
    j.notes,
    j.companyNotes,
    j.benefits,
    j.coverLetter,
    j.description,
    getJobLocations(j).slice(1).join('\n'),
    j.contractConversion?.status || '',
    j.contractConversion?.jobType || '',
    j.contractConversion?.salary || '',
    j.contractConversion?.date || '',
    j.contractConversion?.notes || '',
  ].map(csvCell).join(','));

  const csv = [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csv], {
    type: 'text/csv;charset=utf-8;'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const filename = 'pipelinetrack-jobs-' + new Date().toLocaleDateString('en-CA') + '.csv';
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  toast('CSV downloaded.', 'success');
  const statusEl = document.getElementById('backup-status');
  if (statusEl) {
    statusEl.textContent = '⬇ Exported: ' + filename + ' (' + state.jobs.length + ' jobs)';
    statusEl.className = 'import-status success';
  }
}

// Parses a full CSV string into an array of field arrays,
// correctly handling quoted fields that contain commas and newlines.
/* Parse quoted fields, including embedded separators and newlines, before interpreting column names. */
function _parseCSV(text) {
  const rows = [];
  let field = '';
  let fields = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        fields.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        fields.push(field);
        field = '';
        rows.push(fields);
        fields = [];
        i++; // skip \n
      } else if (ch === '\n') {
        fields.push(field);
        field = '';
        rows.push(fields);
        fields = [];
      } else {
        field += ch;
      }
    }
  }
  // push last field/row
  fields.push(field);
  if (fields.some(f => f !== '')) rows.push(fields);

  return rows;
}

function _importFromCSV(text) {
  const rows = _parseCSV(text);
  if (rows.length < 2) throw new Error('Empty CSV');

  const headers = rows[0].map(h => h.trim().toLowerCase());
  const idx = name => headers.indexOf(name.toLowerCase());
  const get = (fields, col) => (fields[idx(col)] !== undefined ? fields[idx(col)].trim() : '');

  const stageLabelToKey = {};
  Object.entries(STAGE_LABELS).forEach(([k, v]) => {
    stageLabelToKey[v.toLowerCase()] = k;
  });

  // Merge: match by role+company, update existing or add new. Keep jobs not in the file.
  const jobKey = j => (j.role + '|' + j.company).toLowerCase();
  const currentByKey = {};
  state.jobs.forEach((j, i) => {
    currentByKey[jobKey(j)] = i;
  });

  let added = 0,
    updated = 0;
  for (let i = 1; i < rows.length; i++) {
    const f = rows[i];
    const role = get(f, 'role');
    const company = get(f, 'company');
    if (!role && !company) continue;

    const stageRaw = get(f, 'stage').toLowerCase();
    const fitRaw = get(f, 'fit score (%)');
    const fitScore = fitRaw !== '' && !isNaN(parseInt(fitRaw)) ? parseInt(fitRaw) : null;
    const jobFitRaw = get(f, 'job fit score (%)');
    const qualityRaw = get(f, 'posting quality score (%)');

    const rowKey = (role + '|' + company).toLowerCase();
    const existingIdx = currentByKey[rowKey];

    const csvDept = get(f, 'department');
    const csvWorkType = get(f, 'work type');
    const csvHybridDays = get(f, 'in-office days');
    const csvDesc = get(f, 'job description');
    const inferredDept = !csvDept ? inferDepartment(role, csvDesc) : null;
    const inferredWorkType = !csvWorkType ? inferWorkType(csvDesc) : null;

    const csvLocation = get(f, 'location');
    const hasAdditionalLocations = idx('additional locations') !== -1;
    const [primaryLocation = '', ...additionalLocations] = normalizeJobLocations([
      csvLocation, ...get(f, 'additional locations').split(/\r?\n/)
    ]);
    const jobData = {
      role,
      company,
      source: idx('job source') !== -1 ? get(f, 'job source') : (existingIdx !== undefined ? state.jobs[existingIdx].source || '' : ''),
      sourceInferred: idx('job source') === -1 && existingIdx !== undefined ? Boolean(state.jobs[existingIdx].sourceInferred) : false,
      location: hasAdditionalLocations ? primaryLocation : csvLocation,
      ...(hasAdditionalLocations ? { additionalLocations } : {}),
      stage: stageLabelToKey[stageRaw] || 'saved',
      seniority: get(f, 'seniority'),
      jobType: get(f, 'job type'),
      ...(['conversion status', 'conversion job type', 'conversion salary', 'conversion date', 'conversion notes'].some(header => idx(header) !== -1) ? {
        contractConversion: normalizeContractConversion({
          status: get(f, 'conversion status'), jobType: get(f, 'conversion job type'),
          salary: get(f, 'conversion salary'), date: get(f, 'conversion date'), notes: get(f, 'conversion notes')
        })
      } : {}),
      duration: get(f, 'duration'),
      workType: csvWorkType || inferredWorkType || '',
      workTypeInferred: !csvWorkType && !!inferredWorkType,
      hybridDays: /\bhybrid\b/i.test(csvWorkType || inferredWorkType || '') ? csvHybridDays : '',
      department: csvDept || inferredDept || '',
      departmentInferred: !csvDept && !!inferredDept,
      salary: get(f, 'salary'),
      datePosted: get(f, 'date posted'),
      datePostedApproximate: get(f, 'date posted approximate').toLowerCase() === 'true',
      dateApplied: get(f, 'date applied'),
      dateAdded: get(f, 'date added') || new Date().toISOString().slice(0, 10),
      fitScore,
      matched: get(f, 'matched skills') ? get(f, 'matched skills').split(';').map(s => s.trim()).filter(Boolean) : [],
      missing: get(f, 'skill gaps') ? get(f, 'skill gaps').split(';').map(s => s.trim()).filter(Boolean) : [],
      url: get(f, 'url'),
      notes: get(f, 'notes'),
      companyNotes: get(f, 'company notes'),
      benefits: get(f, 'benefits'),
      coverLetter: get(f, 'cover letter'),
      description: csvDesc,
      deadline: get(f, 'deadline'),
      roleProfile: get(f, 'role profile'),
      jobFitScore: jobFitRaw !== '' && !isNaN(parseInt(jobFitRaw)) ? parseInt(jobFitRaw) : null,
      jobQualityScore: qualityRaw !== '' && !isNaN(parseInt(qualityRaw)) ? parseInt(qualityRaw) : null,
      redFlags: get(f, 'red flags') ? get(f, 'red flags').split(';').map(s => s.trim()).filter(Boolean) : [],
    };

    if (typeof analyzeJobForRole === 'function' && (!jobData.roleProfile || jobData.jobFitScore === null || jobData.jobQualityScore === null)) {
      const analysis = analyzeJobForRole(jobData);
      jobData.requirements = analysis.requirements;
      jobData.experience = analysis.experience;
      jobData.parserVersion = analysis.parserVersion;
      jobData.fitScore = fitScore !== null ? fitScore : analysis.score;
      jobData.matched = jobData.matched.length ? jobData.matched : analysis.matched;
      jobData.missing = jobData.missing.length ? jobData.missing : analysis.missing;
      jobData.roleProfile = jobData.roleProfile || analysis.roleProfile;
      jobData.jobQualityScore = jobData.jobQualityScore !== null ? jobData.jobQualityScore : analysis.jobQualityScore;
      jobData.redFlags = jobData.redFlags.length ? jobData.redFlags : analysis.redFlags;
      jobData.jobFitScore = jobData.jobFitScore !== null ? jobData.jobFitScore : analysis.jobFitScore;
    }

    if (existingIdx !== undefined) {
      const existingJob = state.jobs[existingIdx];
      const updatedJob = { ...existingJob, ...jobData };
      if (JSON.stringify(getJobLocations(existingJob)) !== JSON.stringify(getJobLocations(updatedJob))) {
        delete updatedJob.coords;
      }
      state.jobs[existingIdx] = updatedJob;
      initializeStageHistory(state.jobs[existingIdx], true);
      updated++;
    } else {
      state.jobs.push({
        id: 'j' + Date.now() + Math.random().toString(36).slice(2, 6),
        ...jobData
      });
      initializeStageHistory(state.jobs[state.jobs.length - 1], true);
      added++;
    }
  }
  return {
    added,
    updated
  };
}

function _isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function _stringValue(value) {
  return value === null || value === undefined ? '' : String(value);
}

function _normalizeSkillEntry(skill) {
  if (typeof skill === 'string') {
    const name = skill.trim();
    return name ? {
      name,
      level: 'Beginner'
    } : null;
  }
  if (!_isPlainObject(skill)) return null;

  const name = _stringValue(skill.name).trim();
  if (!name) return null;

  return {
    ...skill,
    name,
    level: ['Beginner', 'Intermediate', 'Expert'].includes(skill.level) ? skill.level : 'Beginner',
  };
}

function _normalizeCertEntry(cert) {
  if (typeof cert === 'string') {
    const name = cert.trim();
    return name ? {
      name,
      type: 'Certificate',
      status: 'completed',
      provider: '',
      startDate: '',
      targetDate: '',
      completedDate: '',
      progress: 100,
      description: ''
    } : null;
  }
  if (!_isPlainObject(cert)) return null;

  const name = _stringValue(cert.name).trim();
  if (!name) return null;
  const statuses = ['planned', 'in-progress', 'completed'];
  const status = statuses.includes(cert.status) ? cert.status : 'completed';
  const progress = Number(cert.progress);
  const normalizedProgress = Number.isFinite(progress) ?
    Math.max(0, Math.min(100, Math.round(progress))) :
    (status === 'completed' ? 100 : 0);

  return {
    ...cert,
    name,
    type: _stringValue(cert.type).trim() || 'Certificate',
    status,
    provider: _stringValue(cert.provider),
    startDate: _stringValue(cert.startDate),
    targetDate: _stringValue(cert.targetDate),
    completedDate: _stringValue(cert.completedDate),
    progress: status === 'completed' && normalizedProgress === 0 ? 100 : normalizedProgress,
    description: _stringValue(cert.description),
  };
}

function _normalizeProfile(profile) {
  const source = _isPlainObject(profile) ? profile : {};
  return {
    ...source,
    name: _stringValue(source.name),
    summary: _stringValue(source.summary),
    starStories: (Array.isArray(source.starStories) ? source.starStories : []).filter(_isPlainObject).map(story => ({
      id: _stringValue(story.id).trim() || uid(),
      ...Object.fromEntries(['title', 'tags', 'situation', 'task', 'action', 'result'].map(key => [key, _stringValue(story[key])]))
    })),
    savedSearches: (Array.isArray(source.savedSearches) ? source.savedSearches : []).filter(_isPlainObject).map(search => ({
      id: _stringValue(search.id).trim() || uid(),
      ...Object.fromEntries(['name', 'query', 'stage', 'workType', 'seniority', 'period', 'sort'].map(key => [key, _stringValue(search[key])])),
      showArchived: search.showArchived === true
    })),
    customLinks: (Array.isArray(source.customLinks) ? source.customLinks : [])
      .filter(_isPlainObject)
      .map(link => ({ id: _stringValue(link.id).trim() || uid(), label: _stringValue(link.label).trim(), url: _stringValue(link.url).trim() }))
      .filter(link => link.label || link.url),
    links: {
      linkedin: _stringValue(source.links && source.links.linkedin),
      github: _stringValue(source.links && source.links.github),
      portfolio: _stringValue(source.links && source.links.portfolio),
    },
    skills: (Array.isArray(source.skills) ? source.skills : [])
      .map(_normalizeSkillEntry)
      .filter(Boolean),
    certifications: (Array.isArray(source.certifications) ? source.certifications : [])
      .map(_normalizeCertEntry)
      .filter(Boolean),
  };
}

function _normalizeStringArray(value) {
  return (Array.isArray(value) ? value : [])
    .map(item => _stringValue(item).trim())
    .filter(Boolean);
}

function _normalizeFitScore(value) {
  if (value === null || value === undefined || value === '') return null;
  const score = Number(value);
  return Number.isFinite(score) ? score : null;
}

function _normalizeJob(job) {
  const source = _isPlainObject(job) ? job : {};
  const normalized = {
    ...source,
    id: _stringValue(source.id).trim() || uid(),
    role: _stringValue(source.role).trim() || 'Untitled Role',
    company: _stringValue(source.company).trim() || 'Unknown Company',
    source: _stringValue(source.source),
    sourceInferred: source.sourceInferred === true,
    department: _stringValue(source.department),
    location: _stringValue(source.location),
    url: _stringValue(source.url),
    salary: _stringValue(source.salary),
    datePosted: _stringValue(source.datePosted),
    datePostedApproximate: source.datePostedApproximate === true,
    dateApplied: _stringValue(source.dateApplied),
    dateAdded: _stringValue(source.dateAdded) || new Date().toISOString(),
    deadline: _stringValue(source.deadline),
    seniority: _stringValue(source.seniority),
    jobType: _stringValue(source.jobType),
    contractConversion: normalizeContractConversion(source.contractConversion),
    duration: _stringValue(source.duration),
    workType: _stringValue(source.workType),
    hybridDays: _stringValue(source.hybridDays),
    stage: STAGES.includes(source.stage) ? source.stage : 'saved',
    description: _stringValue(source.description),
    benefits: _stringValue(source.benefits),
    companyNotes: _stringValue(source.companyNotes),
    notes: _stringValue(source.notes),
    coverLetter: _stringValue(source.coverLetter),
    applicationWritingType: ['letter', 'questions', 'both', 'none'].includes(source.applicationWritingType) ? source.applicationWritingType : 'unknown',
    applicationInstructions: _stringValue(source.applicationInstructions),
    applicationQuestions: (Array.isArray(source.applicationQuestions) ? source.applicationQuestions : []).filter(_isPlainObject).map(question => ({
      prompt: _stringValue(question.prompt), answer: _stringValue(question.answer)
    })),
    resumeVaultId: _stringValue(source.resumeVaultId),
    resumeFileName: _stringValue(source.resumeFileName),
    resumeVersion: _stringValue(source.resumeVersion),
    resumeSnapshot: createApplicationResumeSnapshot(source.resumeSnapshot) ? {
      ...createApplicationResumeSnapshot(source.resumeSnapshot),
      capturedAt: _stringValue(source.resumeSnapshot.capturedAt)
    } : null,
    matched: _normalizeStringArray(source.matched),
    missing: _normalizeStringArray(source.missing),
    fitScore: _normalizeFitScore(source.fitScore),
    roleProfile: _stringValue(source.roleProfile),
    jobQualityScore: _normalizeFitScore(source.jobQualityScore),
    jobFitScore: _normalizeFitScore(source.jobFitScore),
    redFlags: _normalizeStringArray(source.redFlags),
  };
  if (Array.isArray(source.additionalLocations)) {
    const [primaryLocation = '', ...additionalLocations] = getJobLocations(normalized);
    normalized.location = primaryLocation;
    normalized.additionalLocations = additionalLocations;
  } else {
    delete normalized.additionalLocations;
  }
  initializeStageHistory(normalized, true);
  return normalized;
}

function _normalizeEntityArray(value) {
  return (Array.isArray(value) ? value : [])
    .filter(_isPlainObject)
    .map(item => ({
      ...item,
      id: _stringValue(item.id).trim() || uid(),
    }));
}

/* Treat imported JSON as external input and normalize supported entities before applying it to live state. */
function _normalizeBackupData(data) {
  if (!_isPlainObject(data)) return null;
  // Pay-planning transfers are not restorable workspace backups.
  if (data.kind === 'pipelinetrack-cash-compass') return null;

  const knownKeys = [
    'jobs',
    'profile',
    'savedCourses',
    'contacts',
    'goals',
    'events',
    'templates',
    'resumes',
    'coverLetters',
  ];
  if (!knownKeys.some(key => Object.prototype.hasOwnProperty.call(data, key))) return null;

  return {
    jobs: (Array.isArray(data.jobs) ? data.jobs : []).map(_normalizeJob),
    profile: _normalizeProfile(data.profile),
    savedCourses: Array.isArray(data.savedCourses) ? data.savedCourses : [],
    contacts: _normalizeEntityArray(data.contacts),
    goals: _normalizeEntityArray(data.goals),
    events: _normalizeEntityArray(data.events),
    templates: _normalizeEntityArray(data.templates),
    resumes: _normalizeEntityArray(data.resumes),
    coverLetters: _normalizeEntityArray(data.coverLetters),
  };
}

function _removeDuplicateResumes() {
  if (!Array.isArray(state.resumes)) return 0;

  const keptByDataUrl = new Map();
  const replacementIds = new Map();
  const uniqueResumes = [];

  state.resumes.forEach(resume => {
    // Only remove byte-for-byte copies of an uploaded file. Files with the
    // same name but different contents remain separate vault entries.
    if (!resume || typeof resume.dataUrl !== 'string' || !resume.dataUrl) {
      uniqueResumes.push(resume);
      return;
    }

    const keptResume = keptByDataUrl.get(resume.dataUrl);
    if (keptResume) {
      replacementIds.set(resume.id, keptResume.id);
      return;
    }

    keptByDataUrl.set(resume.dataUrl, resume);
    uniqueResumes.push(resume);
  });

  if (replacementIds.size) {
    state.jobs.forEach(job => {
      if (job && replacementIds.has(job.resumeVaultId)) {
        job.resumeVaultId = replacementIds.get(job.resumeVaultId);
      }
    });
    state.resumes = uniqueResumes;
  }

  return replacementIds.size;
}

function _isStorageQuotaError(err) {
  return Boolean(err && (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  ));
}

/* Route CSV through job merging and JSON through backup restoration; report persistence failures in the backup panel. */
function importData(file) {
  const isCSV = file.name.toLowerCase().endsWith('.csv');
  const reader = new FileReader();
  reader.onload = e => {
    const statusEl = document.getElementById('backup-status');
    let importSnapshot = null;
    try {
      if (isCSV) {
        const {
          added,
          updated
        } = _importFromCSV(e.target.result);
        migrateJobSalaryPayPeriods();
        migrateJobSources();
        save();
        if (typeof backfillSeniority === 'function') backfillSeniority();
        renderView(state.activeView);
        const freshStatusEl = document.getElementById('backup-status');
        if (freshStatusEl) {
          freshStatusEl.textContent = `⬆ Imported: ${file.name} — ${added} added, ${updated} updated. New jobs not in the file were kept. Note: CSV only merges jobs — use JSON backup to restore skills, contacts, goals, and events.`;
          freshStatusEl.className = 'import-status success';
        }
        toast(`CSV merged: ${added} added, ${updated} updated. Your new jobs were kept.`, 'success');
      } else {
        let parsed;
        try {
          parsed = JSON.parse(e.target.result);
        } catch {
          if (statusEl) {
            statusEl.textContent = 'Could not parse JSON. Check that the file is not empty or corrupted.';
            statusEl.className = 'import-status error';
          }
          return;
        }

        const data = _normalizeBackupData(parsed);
        if (!data) {
          if (statusEl) {
            statusEl.textContent = '✕ Invalid backup file — make sure you\'re using a PipelineTrack export.';
            statusEl.className = 'import-status error';
          }
          return;
        }
        // Keep an in-memory copy so a failed localStorage write does not
        // leave the running app showing an import that was not saved.
        importSnapshot = JSON.parse(JSON.stringify({
          jobs: state.jobs,
          profile: state.profile,
          savedCourses: state.savedCourses,
          contacts: state.contacts,
          goals: state.goals,
          events: state.events,
          templates: state.templates,
          resumes: state.resumes,
          coverLetters: state.coverLetters,
        }));
        // Merge jobs by ID: update existing, add new, keep current-only jobs
        const currentById = {};
        state.jobs.forEach((j, i) => {
          currentById[j.id] = i;
        });
        let added = 0,
          updated = 0;
        data.jobs.forEach(importedJob => {
          if (currentById[importedJob.id] !== undefined) {
            state.jobs[currentById[importedJob.id]] = importedJob;
            updated++;
          } else {
            state.jobs.push(importedJob);
            added++;
          }
        });
        // Merge contacts, events, templates by ID
        const mergeById = (current, incoming) => {
          if (!Array.isArray(incoming)) return current;
          const map = {};
          current.forEach((item, i) => {
            if (item.id) map[item.id] = i;
          });
          incoming.forEach(item => {
            if (item.id && map[item.id] !== undefined) {
              current[map[item.id]] = item;
            } else {
              current.push(item);
            }
          });
          return current;
        };
        // Merge profile: add imported skills/certs that don't already exist; only overwrite text fields if non-empty
        if (data.profile && typeof data.profile === 'object') {
          const imp = data.profile;
          // Skills: merge by lowercased name
          if (Array.isArray(imp.skills)) {
            if (!Array.isArray(state.profile.skills)) state.profile.skills = [];
            const existing = new Set((state.profile.skills || [])
              .map(s => s && s.name ? s.name.toLowerCase() : '')
              .filter(Boolean));
            imp.skills.forEach(s => {
              if (s && s.name && !existing.has(s.name.toLowerCase())) state.profile.skills.push(s);
            });
          }
          // Certifications: merge by lowercased name
          if (Array.isArray(imp.certifications)) {
            if (!Array.isArray(state.profile.certifications)) state.profile.certifications = [];
            const existing = new Set((state.profile.certifications || [])
              .map(c => c && c.name ? c.name.toLowerCase() : '')
              .filter(Boolean));
            imp.certifications.forEach(c => {
              if (c && c.name && !existing.has(c.name.toLowerCase())) state.profile.certifications.push(c);
            });
          }
          // Text fields: only overwrite if current is blank and imported has a value
          if (!state.profile.summary && imp.summary) state.profile.summary = imp.summary;
          if (imp.name && !state.profile.name) state.profile.name = imp.name;
          // Links: overwrite each key only if currently blank
          if (imp.links) {
            if (!state.profile.links) state.profile.links = {
              linkedin: '',
              github: '',
              portfolio: ''
            };
            ['linkedin', 'github', 'portfolio'].forEach(k => {
              if (!state.profile.links[k] && imp.links[k]) state.profile.links[k] = imp.links[k];
            });
          }
        }
        state.profile.customLinks = mergeById(state.profile.customLinks || [], data.profile?.customLinks || []);
        state.profile.starStories = mergeById(state.profile.starStories || [], data.profile?.starStories || []);
        state.profile.savedSearches = mergeById(state.profile.savedSearches || [], data.profile?.savedSearches || []);
        state.contacts = mergeById(state.contacts, data.contacts);
        state.goals = mergeById(state.goals, data.goals);
        state.events = mergeById(state.events, data.events);
        state.templates = mergeById(state.templates, data.templates);
        state.resumes = mergeById(state.resumes, data.resumes);
        state.coverLetters = mergeById(state.coverLetters, data.coverLetters || []);
        if (Array.isArray(data.savedCourses)) {
          const courseSet = new Set(state.savedCourses);
          data.savedCourses.forEach(c => courseSet.add(c));
          state.savedCourses = [...courseSet];
        }
        migrateJobSalaryPayPeriods();
        const removedDuplicates = _removeDuplicateResumes();
        migrateJobSources();
        save();
        let refreshWarning = '';
        try {
          reanalyzeAllJobs();
          if (typeof backfillSeniority === 'function') backfillSeniority();
          renderView(state.activeView);
        } catch (refreshErr) {
          refreshWarning = ' Refresh the page if the screen does not update right away.';
          console.error('PipelineTrack refresh after import failed:', refreshErr);
        }
        const freshStatusEl = document.getElementById('backup-status');
        if (freshStatusEl) {
          freshStatusEl.textContent = `⬆ Imported: ${file.name} — ${added} added, ${updated} updated. Your new jobs were kept.`;
          freshStatusEl.className = 'import-status success';
        }
        if (freshStatusEl && removedDuplicates) {
          freshStatusEl.textContent += ` Removed ${removedDuplicates} duplicate resume${removedDuplicates === 1 ? '' : 's'} from the Resume Vault.`;
        }
        if (freshStatusEl && refreshWarning) freshStatusEl.textContent += refreshWarning;
        toast(`Backup merged: ${added} added, ${updated} updated. Your new jobs were kept.`, 'success');
      }
    } catch (err) {
      if (importSnapshot) {
        Object.assign(state, importSnapshot);
        try {
          save();
        } catch (restoreErr) {
          console.error('PipelineTrack could not restore data after failed import:', restoreErr);
        }
      }
      if (statusEl) {
        statusEl.textContent = isCSV ?
          '✕ Could not read CSV. Make sure it\'s a PipelineTrack CSV export.' :
          '✕ Could not read file. Make sure it\'s a valid .json backup.';
        statusEl.className = 'import-status error';
        if (!isCSV && _isStorageQuotaError(err)) {
          statusEl.textContent = 'Import could not be saved because browser storage is full. Remove some Resume Vault files, then try again.';
        } else if (!isCSV) {
          statusEl.textContent = 'Could not finish importing this backup. Some saved data may be malformed.';
        }
      }
      console.error('PipelineTrack import failed:', err);
    }
  };
  reader.onerror = () => {
    const statusEl = document.getElementById('backup-status');
    if (statusEl) {
      statusEl.textContent = 'Browser could not read this file. Try exporting it again or choose another file.';
      statusEl.className = 'import-status error';
    }
  };
  reader.readAsText(file);
}
