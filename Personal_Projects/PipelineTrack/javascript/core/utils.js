/*
 * Shared parsing, skill matching, fit scoring, dates, formatting, and navigation.
 * Analysis reads catalog.js definitions and the current profile from shared state.
 * These helpers are globals consumed by the views and feature scripts.
 */

'use strict';

/* ══════════════════════════════════════════════════════════
   DEPARTMENT INFERENCE
   ══════════════════════════════════════════════════════════ */
const DEPT_MAP = [{
    dept: 'Engineering',
    keywords: ['engineer', 'developer', 'software', 'backend', 'front-end', 'frontend', 'full stack', 'fullstack', 'devops', 'platform', 'sre', 'infrastructure', 'mobile', 'ios', 'android', 'embedded', 'firmware', 'qa', 'quality assurance', 'test engineer']
  },
  {
    dept: 'Data',
    keywords: ['data scientist', 'data analyst', 'data engineer', 'machine learning', 'ml engineer', 'ai engineer', 'analytics', 'business intelligence', 'bi developer', 'nlp', 'deep learning']
  },
  {
    dept: 'Design',
    keywords: ['designer', 'ux', 'ui ', 'user experience', 'product design', 'visual design', 'graphic design', 'interaction design', 'motion design']
  },
  {
    dept: 'Product',
    keywords: ['product manager', 'product owner', 'program manager', 'scrum master', 'agile coach', 'product lead']
  },
  {
    dept: 'Marketing',
    keywords: ['marketing', 'growth', 'seo', 'content strategist', 'brand', 'social media', 'campaign', 'demand generation', 'copywriter', 'communications']
  },
  {
    dept: 'Sales',
    keywords: ['sales', 'account executive', 'business development', 'bdr', 'sdr', 'account manager', 'revenue', 'partnerships', 'closing deals']
  },
  {
    dept: 'Finance',
    keywords: ['finance', 'accounting', 'financial analyst', 'controller', 'cfo', 'treasury', 'payroll', 'bookkeeper', 'auditor', 'actuary']
  },
  {
    dept: 'HR / People',
    keywords: ['human resources', ' hr ', 'recruiter', 'recruiting', 'talent acquisition', 'people ops', 'people operations', 'compensation', 'onboarding']
  },
  {
    dept: 'Legal',
    keywords: ['legal', 'counsel', 'compliance', 'attorney', 'lawyer', 'paralegal', 'contract', 'regulatory']
  },
  {
    dept: 'IT Operations',
    keywords: ['computer operator', 'computer operations', 'it operations', 'data center', 'mainframe', 'batch processing', 'job scheduling', 'system monitoring', 'network monitoring', 'production support', 'operations support']
  },
  {
    dept: 'Operations',
    keywords: ['operations', 'ops manager', 'supply chain', 'logistics', 'project manager', 'chief of staff', 'process improvement']
  },
  {
    dept: 'Customer Success',
    keywords: ['customer success', 'customer support', 'customer service', 'support engineer', 'technical support', 'help desk', 'client success']
  },
  {
    dept: 'Security',
    keywords: ['security engineer', 'cybersecurity', 'infosec', 'penetration', 'soc analyst', 'threat', 'vulnerability']
  },
  {
    dept: 'Research',
    keywords: ['researcher', 'research scientist', 'r&d', 'research and development', 'scientist', 'lab']
  },
];

function inferWorkType(description) {
  const text = (description || '').toLowerCase();
  if (/\bhybrid\b/.test(text)) return 'Hybrid';
  if (/\bremote\b|\bwork from home\b|\bwfh\b|\bfully remote\b|\b100%\s*remote\b/.test(text)) return 'Remote';
  if (/\bon.?site\b|\bin.?office\b|\bin person\b|\bon location\b/.test(text)) return 'On-site';
  return null;
}

function inferDepartment(role, description) {
  const text = ` ${(role + ' ' + (description || '')).toLowerCase()} `;
  for (const {
      dept,
      keywords
    } of DEPT_MAP) {
    if (keywords.some(kw => text.includes(kw))) return dept;
  }
  return null;
}

/* ══════════════════════════════════════════════════════════
   FIT ANALYSIS
   ══════════════════════════════════════════════════════════ */
// Returns a regex that matches a skill as a whole word/token,
// not as a substring of another word (e.g. "r" won't match "requirements").
function _skillRegex(skill) {
  const canonical = canonicalSkill(skill);
  if (skillRegexCache.has(canonical)) return skillRegexCache.get(canonical);
  const names = [canonical, ...Object.keys(SKILL_ALIASES).filter(name => SKILL_ALIASES[name] === canonical)];
  const esc = names.sort((a, b) => b.length - a.length).map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const regex = new RegExp('(?<![a-zA-Z0-9])(?:' + esc + ')(?![a-zA-Z0-9])', 'i');
  skillRegexCache.set(canonical, regex);
  return regex;
}

const skillRegexCache = new Map();

const SKILL_ALIASES = {
  golang: 'go',
  'go language': 'go',
  'node.js': 'nodejs',
  'node js': 'nodejs',
  'react.js': 'react',
  reactjs: 'react',
  'vue.js': 'vue',
  'next.js': 'nextjs',
  'amazon web services': 'aws',
  'google cloud platform': 'gcp',
  'google cloud': 'gcp',
  'postgres': 'postgresql',
  'k8s': 'kubernetes',
  'scikit learn': 'scikit-learn',
  sklearn: 'scikit-learn',
  'microsoft excel': 'excel',
  'ms excel': 'excel',
  'powerbi': 'power bi',
  'restapi': 'rest',
  'rest api': 'rest',
  restful: 'rest',
};
const JOB_PARSER_VERSION = 4;

function canonicalSkill(skill) {
  const name = String(skill || '').trim().toLowerCase();
  return SKILL_ALIASES[name] || name;
}

// Common words need evidence at the occurrence, not elsewhere in the posting.
const AMBIGUOUS_SKILL_CONTEXT = {
  go: 'golang|goroutines?',
  rust: 'cargo|rustc',
  swift: 'swiftui|ios|xcode',
  react: 'reactjs|jsx|tsx',
  express: 'expressjs|nodejs|node\\.js',
  spring: 'spring boot|java',
  flask: 'python',
  ruby: 'rails',
  dart: 'flutter',
  elixir: 'phoenix|erlang',
  spark: 'apache|pyspark',
  sketch: 'design tool|design software',
  excel: 'microsoft|spreadsheets?',
  windows: 'microsoft|operating system',
  r: 'rstudio|statistics|statistical',
  rest: 'restful|http',
};

function isSkillOccurrence(text, skill, index, length) {
  if (canonicalSkill(text.slice(index, index + length)) !== text.slice(index, index + length).toLowerCase()) return true;
  const context = AMBIGUOUS_SKILL_CONTEXT[skill.toLowerCase()];
  if (context === undefined) return true;
  const before = text.slice(0, index).split(/[\n.!?;]/).pop();
  const after = text.slice(index + length).split(/[\n.!?;]/)[0];
  // A standalone entry or an explicitly labeled skills list is intentional.
  if (/^\s*(?:[-*•]\s*)?$/.test(before) && !after.trim()) return true;
  if (/\b(?:skills|technologies|tech stack|languages|frameworks|tools)\s*:\s*[^:]*$/i.test(before)) return true;
  // Adjacent catalog entries distinguish "Python, Go, SQL" from ordinary prose.
  const neighbors = before.match(/([a-z0-9+#.]+)\s*[,/|]\s*$/i) ||
    after.match(/^\s*[,/|]\s*([a-z0-9+#.]+)/i);
  if (neighbors && KNOWN_SKILLS.has(neighbors[1].toLowerCase())) return true;
  if (/\b(?:programming (?:in|with)|coded? in|written in|developed in|experience (?:in|with)|knowledge of|proficien(?:cy|t) in|expertise in)\s*$/i.test(before)) return true;
  if (/^\s*(?:programming|language|framework|developer|development|libraries|library|sdk|api|applications?|services?|code|required|preferred|experience|expertise)\b/i.test(after)) return true;
  // Product qualifiers must be close to the name to avoid document-wide guesses.
  return new RegExp('\\b(?:' + context + ')\\b', 'i').test(before.slice(-32) + ' ' + after.slice(0, 32));
}

function hasSkill(text, skill) {
  const re = new RegExp(_skillRegex(skill).source, 'gi');
  let match;
  while ((match = re.exec(text)) !== null) {
    if (isSkillOccurrence(text, skill, match.index, match[0].length)) return true;
  }
  return false;
}

// Keep source evidence and qualifiers together so scoring and review agree.
/* Track listing sections and evidence so required, preferred, alternative, and negated skill mentions remain distinct. */
function parseJobRequirements(description, excludedSkills = []) {
  const excluded = new Set(excludedSkills.map(canonicalSkill));
  const skills = new Map();
  const profileSkills = typeof state !== "undefined" ? (state.profile ?.skills || []).map(skill => skill.name) : [];
  const candidates = new Set([...KNOWN_SKILLS, ...profileSkills].map(canonicalSkill).filter(Boolean));
  const experience = [];
  let section = 'unspecified';
  const headings = [
    ['preferred', /^(?:preferred|desired|bonus|nice[- ]to[- ]have)(?: qualifications| skills| requirements)?$/i],
    ['required', /^(?:(?:minimum|required|basic)(?: (?:qualifications|skills|requirements))?|requirements|qualifications|skills (?:and|&) experience|what you(?:.ll)? bring|what we.re looking for|must[- ]haves?|you(?:.ll)? need)$/i],
    ['responsibilities', /^(?:responsibilities|duties|what you.ll do|the role|your impact)$/i],
    ['company', /^(?:about(?: us| the company)?|who we are|our company|company overview)$/i],
    ['benefits', /^(?:benefits(?: and perks)?|perks|what we offer|compensation(?: and benefits)?|equal opportunity(?: employer)?)$/i],
  ];
  for (const raw of String(description || '').split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•#▪◦–—]+|\d+[.)])\s*/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    const heading = (colon >= 0 ? line.slice(0, colon) : line).replace(/[*_:]+$/g, '').trim();
    const found = headings.find(([, pattern]) => pattern.test(heading));
    if (found) section = found[0];
    if (['company', 'benefits'].includes(section)) continue;
    const body = found ? (colon >= 0 ? line.slice(colon + 1).trim() : '') : line;
    if (!body) continue;
    // Split clauses, but retain dots in product names and decimal experience.
    const clauses = body.replace(/\b(required|preferred|optional|bonus)(?:\s*,\s*|\s+and\s+)/gi, '$1;')
      .replace(/,\s*(?=[^,;]+\b(?:required|preferred|optional|bonus)\b)/gi, ';')
      .split(/;|[.!?](?:\s+|$)|\bbut\b/i).map(s => s.trim()).filter(Boolean);
    for (const clause of clauses) {
      const priority = /\b(?:required|must|mandatory|essential)\b/i.test(clause) ? 'required' :
        /\b(?:preferred|bonus|nice[- ]to[- ]have|a plus|desirable|optional)\b/i.test(clause) ? 'preferred' :
        section === 'required' || section === 'preferred' ? section : 'unspecified';
      const clauseSkills = [];
      for (const skill of candidates) {
        if (excluded.has(skill)) continue;
        const re = new RegExp(_skillRegex(skill).source, 'gi');
        let match;
        while ((match = re.exec(clause)) !== null) {
          if (!isSkillOccurrence(clause, skill, match.index, match[0].length)) continue;
          const before = clause.slice(0, match.index);
          const after = clause.slice(match.index + match[0].length);
          const negated = isNegatedSkillOccurrence(before, after);
          if (negated) continue;
          const evidence = {
            skill,
            priority,
            section,
            evidence: clause
          };
          clauseSkills.push(skill);
          const existing = skills.get(skill);
          const rank = {
            preferred: 0,
            unspecified: 1,
            required: 2
          };
          if (!existing || rank[priority] > rank[existing.priority] ||
            (rank[priority] === rank[existing.priority] && existing.alternatives && !/\bor\b/i.test(clause))) skills.set(skill, evidence);
          break;
        }
      }
      // Only connect adjacent recognized skills joined explicitly by “or”.
      const occurrences = clauseSkills.map(skill => {
        const match = new RegExp(_skillRegex(skill).source, 'i').exec(clause);
        return {
          skill,
          start: match.index,
          end: match.index + match[0].length
        };
      }).sort((a, b) => a.start - b.start);
      for (let i = 1; i < occurrences.length; i++) {
        const left = occurrences[i - 1],
          right = occurrences[i];
        if (!/^\s*(?:,\s*)?or\s+$/i.test(clause.slice(left.end, right.start))) continue;
        const group = [...new Set([...(skills.get(left.skill) ?.alternatives || [left.skill]), right.skill])];
        group.forEach(skill => {
          const requirement = skills.get(skill);
          if (requirement ?.evidence === clause) requirement.alternatives = group;
        });
      }
      const years = /\b(\d+(?:\.\d+)?)\s*(?:[-–]\s*(\d+(?:\.\d+)?))?\s*(\+|or more|or above)?\s*years?\b/gi;
      let match;
      while ((match = years.exec(clause)) !== null) {
        const after = clause.slice(match.index + match[0].length).split(/(?:,?\s+and\s+)?\b\d+(?:\.\d+)?\s*(?:\+\s*)?years?\b/i)[0];
        if (/\b(?:not required|not necessary)\b/i.test(after)) continue;
        const overall = /\b(?:overall|total|professional|industry|work)\b/i.test(after) && !/\b(?:in|with|using)\s+/i.test(after);
        const before = clause.slice(0, match.index);
        const linked = overall ? [] : clauseSkills.filter(skill => _skillRegex(skill).test(after) ||
          new RegExp(_skillRegex(skill).source + '\\s*[:(]?\\s*$', 'i').test(before));
        experience.push({
          minimum: Number(match[1]),
          maximum: match[2] ? Number(match[2]) : null,
          skills: linked,
          scope: linked.length ? 'skill' : 'overall',
          priority,
          evidence: clause
        });
      }
    }
  }
  return {
    requirements: [...skills.values()],
    experience
  };
}

function isNegatedSkillOccurrence(before, after) {
  return /\b(?:no|without)\s+(?:(?:prior|previous|professional|experience|knowledge|of|in|with|any)\s+)*$/i.test(before) ||
    /^\s*(?:(?:experience|knowledge|expertise)\s+)?(?:is\s+)?(?:not (?:required|necessary|a requirement)|unnecessary|isn.t required)\b/i.test(after) ||
    /\b(?:not required|not necessary)\s*:?\s*$/i.test(before);
}

const ROLE_FIT_PROFILES = [{
    id: 'software',
    label: 'Software Engineering',
    patterns: [/software|frontend|front-end|backend|back-end|full[\s-]?stack|developer|engineer|web/i],
    core: ['javascript', 'typescript', 'python', 'java', 'react', 'nodejs', 'sql', 'api', 'git', 'testing'],
    important: ['html', 'css', 'nextjs', 'vue', 'angular', 'aws', 'docker', 'rest', 'graphql', 'ci/cd']
  },
  {
    id: 'data',
    label: 'Data / Analytics',
    patterns: [/data|analytics|business intelligence|bi\b|machine learning|ml\b|ai\b/i],
    core: ['sql', 'python', 'data analysis', 'pandas', 'numpy', 'statistics', 'tableau', 'power bi', 'excel'],
    important: ['machine learning', 'spark', 'r', 'tensorflow', 'pytorch', 'data science']
  },
  {
    id: 'it-support',
    label: 'IT / Support',
    patterns: [/it support|help desk|desktop support|technical support|systems?|network|computer operations|production support/i],
    core: ['linux', 'windows', 'active directory', 'ticketing', 'troubleshooting', 'customer support', 'communication'],
    important: ['networking', 'security', 'bash', 'powershell', 'jira', 'sql']
  },
  {
    id: 'project',
    label: 'Project / Product',
    patterns: [/project manager|program manager|product manager|scrum master|product owner|operations manager/i],
    core: ['project management', 'agile', 'scrum', 'jira', 'communication', 'leadership', 'stakeholder management'],
    important: ['product management', 'roadmap', 'analytics', 'sql', 'collaboration']
  },
  {
    id: 'customer',
    label: 'Customer / Banking',
    patterns: [/customer|client|support|success|banking|teller|financial services|call center/i],
    core: ['customer service', 'customer support', 'communication', 'problem solving', 'teamwork'],
    important: ['salesforce', 'crm', 'banking', 'financial operations', 'excel']
  }
];

function inferRoleFitProfile(role, description, department) {
  const text = `${role || ''} ${department || ''} ${description || ''}`;
  return ROLE_FIT_PROFILES.find(profile => profile.patterns.some(pattern => pattern.test(text))) || {
    id: 'general',
    label: 'General',
    core: [],
    important: []
  };
}

function skillWeightForProfile(skill, profile) {
  if (!profile || profile.id === 'general') return 1;
  if ((profile.core || []).some(s => s === skill || s.includes(skill) || skill.includes(s))) return 2.25;
  if ((profile.important || []).some(s => s === skill || s.includes(skill) || skill.includes(s))) return 1.5;
  return 1;
}

function detectJobRedFlags(jobLike) {
  const text = `${jobLike.role || ''}\n${jobLike.description || ''}\n${jobLike.benefits || ''}`.toLowerCase();
  const flags = [];
  const add = label => {
    if (!flags.includes(label)) flags.push(label);
  };
  if (/\bfast[\s-]?paced\s+environment\b/.test(text)) add('Fast-paced wording');
  if (/\bwear\s+many\s+hats\b|\bjack\s+of\s+all\s+trades\b/.test(text)) add('Broad/unfocused responsibilities');
  if (/\brockstar\b|\bninja\b|\bguru\b|\bwizard\b/.test(text)) add('Hype-heavy title language');
  if (/\bmust\s+be\s+available\s+24\/7\b|\bon\s+call\b|\bweekends?\b/.test(text)) add('Possible schedule pressure');
  if (/\bunpaid\b|\bvolunteer\b|\bequity\s+only\b/.test(text)) add('Possible unpaid or equity-only work');
  if (/\bentry[\s-]?level\b[\s\S]{0,250}\b(?:5|6|7|8|9|10)\+?\s+years?\b/.test(text)) add('Entry-level role asks for high experience');
  if (/\bcompetitive\s+(?:salary|pay|compensation)\b/.test(text)) add('Compensation is vague');
  if (!jobLike.salary) add('No salary detected');
  if (!jobLike.location && !jobLike.workType) add('Location/work model unclear');
  return flags;
}

function calculateJobQualityScore(jobLike, skillTotal) {
  const redFlags = detectJobRedFlags(jobLike);
  const benefits = parseBenefits(`${jobLike.benefits || ''}\n${jobLike.description || ''}`);
  let score = 100;
  if (!jobLike.salary) score -= 18;
  if (!jobLike.workType) score -= 10;
  if (!jobLike.location) score -= 8;
  if (!jobLike.jobType) score -= 6;
  if (!skillTotal) score -= 10;
  if (!benefits.length) score -= 8;
  if (/\bcover\s+letter\b/i.test(jobLike.description || '')) score -= 3;
  if (/\bassessment\b|\btake[\s-]?home\b|\bcoding\s+(?:challenge|test)\b|\bcase\s+study\b/i.test(jobLike.description || '')) score -= 5;
  score -= Math.min(redFlags.length * 7, 28);
  return Math.max(0, Math.min(100, score));
}

function calculateJobFitScore(fitScore, qualityScore, redFlags) {
  if (fitScore === null || fitScore === undefined) return null;
  const quality = qualityScore === null || qualityScore === undefined ? 70 : qualityScore;
  const penalty = Math.min((redFlags || []).length * 3, 15);
  return Math.max(0, Math.min(100, Math.round((fitScore * 0.72) + (quality * 0.28) - penalty)));
}

/* Combine requirement coverage, role weighting, listing quality, and warning signals into the stored analysis fields. */
function analyzeJobForRole(jobLike) {
  const description = jobLike.description || '';
  if (!description.trim()) return {
    score: null,
    matched: [],
    missing: [],
    requirements: [],
    experience: [],
    parserVersion: JOB_PARSER_VERSION,
    roleProfile: 'General',
    jobQualityScore: calculateJobQualityScore(jobLike, 0),
    redFlags: detectJobRedFlags(jobLike),
    jobFitScore: null
  };

  const profile = inferRoleFitProfile(jobLike.role, description, jobLike.department);
  const base = analyzeJob(description, profile, jobLike.excludedSkills || []);
  const jobQualityScore = calculateJobQualityScore(jobLike, base.matched.length + base.missing.length);
  const redFlags = detectJobRedFlags(jobLike);
  return {
    ...base,
    parserVersion: JOB_PARSER_VERSION,
    roleProfile: profile.label,
    jobQualityScore,
    redFlags,
    jobFitScore: calculateJobFitScore(base.score, jobQualityScore, redFlags)
  };
}

function profileByLabel(label) {
  return ROLE_FIT_PROFILES.find(profile => profile.label === label) || null;
}

function calculateRoleWeightedSkillScore(matched, missing, roleProfileLabel, requirements = []) {
  const profile = profileByLabel(roleProfileLabel);
  const matchedList = Array.isArray(matched) ? matched : [];
  const missingList = Array.isArray(missing) ? missing : [];
  const total = matchedList.length + missingList.length;
  if (total === 0) return null;
  const weight = skill => skillWeightForProfile(skill, profile) * ({
    required: 2,
    preferred: 0.5
  } [requirements.find(r => r.skill === skill) ?.priority] || 1);
  const {
    weightedMatched,
    weightedMissing
  } = requirementScoreWeights(matchedList, missingList, requirements, weight);
  return Math.round((weightedMatched / (weightedMatched + weightedMissing)) * 100);
}

/* Count an alternative requirement once when any accepted skill matches; stronger independent mentions still count separately. */
function requirementScoreWeights(matched, missing, requirements, weight) {
  const seen = new Set();
  let weightedMatched = 0,
    weightedMissing = 0;
  for (const skill of [...matched, ...missing]) {
    if (seen.has(skill)) continue;
    const requirement = requirements.find(r => r.skill === skill);
    const alternatives = requirement ?.alternatives || [skill];
    // A separate, stronger mention of a skill must still count independently.
    const group = alternatives.filter(candidate => [...matched, ...missing].includes(candidate) &&
      (candidate === skill || (requirements.find(r => r.skill === candidate) ?.evidence === requirement ?.evidence &&
        requirements.find(r => r.skill === candidate) ?.alternatives ?.join('|') === alternatives.join('|'))));
    group.forEach(candidate => seen.add(candidate));
    const groupWeight = Math.max(...group.map(weight));
    if (group.some(candidate => matched.includes(candidate))) weightedMatched += groupWeight;
    else weightedMissing += groupWeight;
  }
  return {
    weightedMatched,
    weightedMissing
  };
}

function analyzeJob(description, roleProfile = null, excludedSkills = []) {
  if (!description || !description.trim()) return {
    score: null,
    matched: [],
    missing: []
  };

  const userSkills = state.profile.skills.map(s => canonicalSkill(s.name));

  // Extract known skills mentioned in cert/license/degree descriptions
  const certText = (state.profile.certifications || [])
    .map(c => c.description || '').join(' ').toLowerCase();
  const certSkills = certText ? [...KNOWN_SKILLS].filter(skill => hasSkill(certText, skill)) : [];
  const allUserSkills = [...new Set([...userSkills, ...certSkills.map(canonicalSkill)])];

  // Check known skills by looking for them as whole words in the job description
  const {
    requirements,
    experience
  } = parseJobRequirements(description, excludedSkills);
  const foundInJob = requirements.map(r => r.skill);
  const matched = foundInJob.filter(skill => allUserSkills.includes(skill));
  const missing = foundInJob.filter(skill => !matched.includes(skill));

  const total = matched.length + missing.length;
  const weight = skill => skillWeightForProfile(skill, roleProfile) * ({
    required: 2,
    preferred: 0.5
  } [requirements.find(r => r.skill === skill).priority] || 1);
  const {
    weightedMatched,
    weightedMissing
  } = requirementScoreWeights(matched, missing, requirements, weight);
  const weightedTotal = weightedMatched + weightedMissing;
  const score = total === 0 ? 0 : Math.round((weightedMatched / weightedTotal) * 100);

  return {
    score,
    matched,
    missing,
    requirements,
    experience
  };
}

function fitBadgeClass(score) {
  if (score === null) return 'fit-none';
  if (score >= 70) return 'fit-high';
  if (score >= 40) return 'fit-mid';
  return 'fit-low';
}

function fitBadgeLabel(score) {
  return score === null ? 'No desc' : `${score}%`;
}

/* ══════════════════════════════════════════════════════════
   HELPERS
   ══════════════════════════════════════════════════════════ */
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function getPayPeriodLabel(period) {
  const labels = {
    hour: 'hour',
    day: 'day',
    week: 'week',
    month: 'month',
    year: 'year'
  };
  return labels[period] || '';
}

function inferPayPeriodFromSalary(raw) {
  if (!raw || typeof raw !== 'string') {
    return {
      payPeriod: 'year',
      inferred: false
    };
  }

  raw = formatSalary(raw);
  const values = [];
  raw.replace(/(?:[$£€]\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*([kK])?/g, (_, amount, suffix) => {
    const n = Number(amount.replace(/,/g, ''));
    if (Number.isFinite(n) && n > 0) values.push(suffix ? n * 1000 : n);
    return _;
  });

  if (!values.length) {
    return {
      payPeriod: 'year',
      inferred: false
    };
  }

  const max = Math.max(...values);
  let payPeriod = 'year';
  if (/\bk\b|\d\s*k\b/i.test(raw) || max >= 10000) payPeriod = 'year';
  else if (max <= 250) payPeriod = 'hour';
  else if (max <= 1500) payPeriod = 'day';
  else if (max <= 7000) payPeriod = 'month';

  return {
    payPeriod,
    inferred: true
  };
}

/* Separate salary text from its period while retaining whether the period was inferred for the form preview. */
function splitSalaryAndPayPeriod(raw) {
  const inferred = inferPayPeriodFromSalary(raw);
  const fallback = {
    salary: raw || '',
    payPeriod: inferred.payPeriod,
    payPeriodInferred: inferred.inferred
  };
  if (!raw || typeof raw !== 'string') return fallback;

  const periodPatterns = [{
      value: 'hour',
      regex: /(?:\/\s*(?:h|hr|hrs|hour)|\b(?:per\s+)?(?:hours?|hourly|hrs?))\b/i
    },
    {
      value: 'day',
      regex: /(?:\/\s*d|\b(?:per\s+)?(?:day|daily))\b/i
    },
    {
      value: 'week',
      regex: /(?:\/\s*w|\b(?:per\s+)?(?:week|weekly|wk))\b/i
    },
    {
      value: 'month',
      regex: /(?:\/\s*|\bper\s+|\b)(?:month|monthly|mo)\b/i
    },
    {
      value: 'year',
      regex: /(?:\/\s*y|\bp\.?a\.?|\b(?:per\s+)?(?:year|yearly|annual|annually|yr))\b/i
    }
  ];
  const match = periodPatterns.find(period => period.regex.test(raw));
  if (!match) return fallback;

  const salary = raw
    .replace(match.regex, '')
    .replace(/\s*\/\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    salary,
    payPeriod: match.value,
    payPeriodInferred: false
  };
}

function formatSalaryWithPayPeriod(raw, period) {
  if (typeof raw === 'string' && !/\d/.test(raw)) return raw.trim();
  const split = splitSalaryAndPayPeriod(raw);
  const formattedSalary = formatSalary(split.salary).trim();
  if (!formattedSalary) return '';
  const selectedPeriod = !split.payPeriodInferred && split.salary !== raw ? split.payPeriod : period || split.payPeriod;
  const label = getPayPeriodLabel(selectedPeriod);
  return label ? `${formattedSalary} / ${label}` : formattedSalary;
}
// Converts salary input like "80k", "10k-100k", "150000" → "$80,000", "$10,000 – $100,000"
function formatSalary(raw) {
  if (!raw || typeof raw !== 'string') return raw;
  const text = raw.trim().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\u00a0/g, ' ')
    .replace(/^(?:(?:base\s+)?(?:salary|pay|compensation)(?:\s+range)?|rate)\s*:\s*/i, '');
  const amount = '(?:(USD|CAD|AUD|GBP|EUR)\\s*|([$£€])\\s*)?((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?)\\s*([km]\\b)?';
  const expression = new RegExp('^(?:(up to|from|starting at|at least|about|approximately)\\s+)?' + amount + '(?:\\s*(?:-|to)\\s*' + amount + ')?([\\s\\S]*)$', 'i');
  const match = text.match(expression);
  if (!match) return raw.trim();
  const [, qualifier, codeA, symbolA, numberA, scaleA, codeB, symbolB, numberB, scaleB, tail] = match;
  // Do not convert malformed numbers, mixed currencies, or partial ranges.
  if (/^[\d,.]|^\s*(?:-|to\b)/i.test(tail) || (codeA && codeB && codeA.toUpperCase() !== codeB.toUpperCase()) || (symbolA && symbolB && symbolA !== symbolB)) return raw.trim();
  const trailingCurrency = tail.match(/^\s*(USD|CAD|AUD|GBP|EUR)\b/i);
  const currency = (codeA || codeB || (trailingCurrency && trailingCurrency[1]) || '').toUpperCase();
  if (trailingCurrency && (codeA || codeB) && trailingCurrency[1].toUpperCase() !== currency) return raw.trim();
  const suffix = trailingCurrency ? tail.slice(trailingCurrency[0].length) : tail;
  const symbol = symbolA || symbolB;
  if (symbol && currency && ({
      USD: '$',
      CAD: '$',
      AUD: '$',
      GBP: '£',
      EUR: '€'
    })[currency] !== symbol) return raw.trim();
  const prefix = currency ? `${currency} ` : symbol || '$';
  let a = Number(numberA.replace(/,/g, ''));
  let b = numberB ? Number(numberB.replace(/,/g, '')) : null;
  // A shared suffix belongs to both endpoints in shorthand like 80-100k.
  const sharedA = scaleA || (a < 1000 && scaleB ? scaleB : '');
  const sharedB = scaleB || (b !== null && b < 1000 && scaleA ? scaleA : '');
  const multiplier = scale => /k/i.test(scale) ? 1000 : /m/i.test(scale) ? 1000000 : 1;
  a *= multiplier(sharedA);
  if (b !== null) b *= multiplier(sharedB);
  if (!(a > 0) || (b !== null && (!(b > 0) || b < a))) return raw.trim();
  const fmt = value => prefix + value.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2
  });
  return `${qualifier ? qualifier + ' ' : ''}${fmt(a)}${b !== null ? ' – ' + fmt(b) : ''}${suffix.trim() ? ' ' + suffix.trim() : ''}`;
}

function extractSalaryFromPosting(text) {
  const money = '(?:(?:USD|CAD|AUD|GBP|EUR)\\s*|[$£€]\\s*)?\\d[\\d,]*(?:\\.\\d{1,2})?\\s*[km]?\\b';
  const period = '(?:(?:/|per\\s+)\\s*(?:hours?|hrs?|h|days?|d|weeks?|wk|w|months?|mo|years?|yrs?|y)|hourly|daily|weekly|monthly|annually|annual|yearly)\\b';
  const candidate = new RegExp('(?:(?:up to|from|starting at|at least)\\s+)?' + money + '(?:\\s*(?:[-–—]|to)\\s*' + money + ')?(?:\\s*(?:USD|CAD|AUD|GBP|EUR))?(?:\\s*' + period + ')?', 'gi');
  const lines = String(text || '').split('\n');
  const labeled = lines.filter(line => /\b(?:base\s+salary|salary|pay\s+range|compensation|hourly\s+rate|pay\s+rate)\b/i.test(line));
  for (const original of [...labeled, ...lines.filter(line => /[$£€]|\b(?:USD|CAD|AUD|GBP|EUR)\b/i.test(line))]) {
    const line = labeled.includes(original) ? original.replace(/^[\s\S]*?\b(?:base\s+salary|salary|pay\s+range|compensation|hourly\s+rate|pay\s+rate)\b/i, '') : original;
    for (const match of line.matchAll(candidate)) {
      if (!/[$£€]|\d\s*[km]\b|\b(?:USD|CAD|AUD|GBP|EUR)\b/i.test(match[0]) && !labeled.includes(original)) continue;
      // Keep compensation extras without pulling the remainder of the listing into the field.
      const after = line.slice(match.index + match[0].length);
      if (/^\s*(?:%|years?\b|months?\s+(?:of\s+)?experience\b)/i.test(after)) continue;
      const extra = after.match(/^\s*(\+\s*(?:[\d$£€.,k%]+\s*)?(?:bonus|equity|commission)(?:\s*(?:and|\+)\s*(?:bonus|equity|commission))?)/i);
      return match[0].trim() + (extra ? ' ' + extra[1].trim() : '');
    }
  }
  return '';
}

function formatDate(iso) {
  // Date-only values describe a local calendar day, not midnight UTC.
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + 'T00:00:00' : iso);
  const preference = document.documentElement.getAttribute('data-date-format');
  if (preference === 'mdy' || preference === 'dmy') {
    return d.toLocaleDateString(preference === 'dmy' ? 'en-GB' : 'en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric'
  });
}

const EMPTY_STATE_SVGS = {
  '📋': `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="12" y="8" width="40" height="48" rx="4" fill="var(--card)" stroke="var(--border)" stroke-width="2"/>
    <rect x="20" y="18" width="24" height="3" rx="1.5" fill="var(--border)"/>
    <rect x="20" y="26" width="18" height="3" rx="1.5" fill="var(--border)"/>
    <rect x="20" y="34" width="20" height="3" rx="1.5" fill="var(--border)"/>
    <rect x="24" y="4" width="16" height="8" rx="2" fill="var(--accent-dim)" stroke="var(--accent)" stroke-width="1.5"/>
  </svg>`,
  '📭': `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="8" y="20" width="48" height="32" rx="4" fill="var(--card)" stroke="var(--border)" stroke-width="2"/>
    <path d="M8 24l24 16 24-16" stroke="var(--border)" stroke-width="2" stroke-linejoin="round"/>
    <path d="M36 12h16M44 8v8" stroke="var(--text-muted)" stroke-width="2" stroke-linecap="round"/>
  </svg>`,
  '🔍': `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="28" cy="28" r="16" fill="var(--card)" stroke="var(--border)" stroke-width="2.5"/>
    <line x1="40" y1="40" x2="54" y2="54" stroke="var(--border)" stroke-width="3" stroke-linecap="round"/>
    <line x1="22" y1="28" x2="34" y2="28" stroke="var(--text-muted)" stroke-width="2" stroke-linecap="round"/>
    <line x1="28" y1="22" x2="28" y2="34" stroke="var(--text-muted)" stroke-width="2" stroke-linecap="round"/>
  </svg>`,
  '⏱': `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="36" r="20" fill="var(--card)" stroke="var(--border)" stroke-width="2.5"/>
    <line x1="32" y1="36" x2="32" y2="24" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="32" y1="36" x2="42" y2="40" stroke="var(--text-muted)" stroke-width="2" stroke-linecap="round"/>
    <rect x="26" y="10" width="12" height="4" rx="2" fill="var(--border)"/>
  </svg>`,
  '👤': `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="22" r="12" fill="var(--card)" stroke="var(--border)" stroke-width="2"/>
    <path d="M10 54c0-12.15 9.85-22 22-22s22 9.85 22 22" fill="var(--card)" stroke="var(--border)" stroke-width="2"/>
  </svg>`,
  '🧠': `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="32" cy="32" rx="20" ry="16" fill="var(--card)" stroke="var(--border)" stroke-width="2"/>
    <path d="M32 16c0 0-4 4-4 8s4 8 4 8" stroke="var(--text-muted)" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M20 28c4 0 6 4 6 4" stroke="var(--text-muted)" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M44 28c-4 0-6 4-6 4" stroke="var(--text-muted)" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`,
};

function emptyStateHTML(emoji, title, subtitle = '') {
  const svg = EMPTY_STATE_SVGS[emoji];
  return `<div class="empty-state">
    ${svg ? `<div class="empty-state-illustration">${svg}</div>` : `<div class="empty-state-emoji">${emoji}</div>`}
    <div class="empty-state-title">${title}</div>
    ${subtitle ? `<div class="empty-state-sub">${subtitle}</div>` : ''}
  </div>`;
}

function toast(msg, type = '', opts = {}) {
  window.playFeedbackSound?.(opts.sound || type);
  const el = document.getElementById('toast');
  clearTimeout(el._t);
  if (opts && opts.undo) {
    el.innerHTML = `<span class="toast-msg">${escHtml(msg)}</span><button class="toast-undo-btn">Undo</button>`;
    el.querySelector('.toast-undo-btn').addEventListener('click', () => {
      clearTimeout(el._t);
      el.className = 'toast';
      opts.undo();
    });
  } else {
    el.textContent = msg;
  }
  el.className = `toast show${type ? ' ' + type : ''}`;
  el._t = setTimeout(() => {
    el.className = 'toast';
  }, opts && opts.undo ? 5000 : 3000);
}

function jobDateISO(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function jobDateInputOrder() {
  return typeof document !== 'undefined' && document.documentElement?.getAttribute?.('data-date-format') === 'dmy' ? 'dmy' : 'mdy';
}

/* Normalize exact and relative dates to a local calendar day; preserve approximate posting ages and reject invalid dates. */
function parseJobDate(value, reference = new Date(), order = jobDateInputOrder()) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return {
    date: '',
    approximate: false
  };
  const base = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate(), 12);
  const approximate = /^on or before\s+/.test(text);
  const calendar = text.replace(/^on or before\s+/, '');
  const calendarResult = (year, month, day, ambiguous = false) => {
    const date = new Date(year, month - 1, day, 12);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    const result = { date: jobDateISO(date), approximate };
    if (ambiguous) result.inputOrder = order;
    return result;
  };
  const exact = calendar.match(/^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/);
  if (exact) {
    return calendarResult(Number(exact[1]), Number(exact[3]), Number(exact[4]));
  }
  const numeric = calendar.match(/^(\d{1,2})([/.\-])(\d{1,2})\2(\d{4})$/);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[3]);
    const dayFirst = first > 12 || (second <= 12 && order === 'dmy');
    return calendarResult(Number(numeric[4]), dayFirst ? second : first, dayFirst ? first : second, first <= 12 && second <= 12 && first !== second);
  }
  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const monthFirst = calendar.match(/^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,\s*|\s+)(\d{4})$/);
  const dayFirst = calendar.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\.?(?:,\s*|\s+)(\d{4})$/);
  if (monthFirst || dayFirst) {
    const name = monthFirst ? monthFirst[1] : dayFirst[2];
    const month = months.findIndex(candidate => candidate === name || candidate.slice(0, 3) === name || candidate === 'september' && name === 'sept') + 1;
    return month ? calendarResult(Number((monthFirst || dayFirst)[3]), month, Number(monthFirst ? monthFirst[2] : dayFirst[1])) : null;
  }
  if (['today', 'yesterday', 'tomorrow'].includes(text)) {
    base.setDate(base.getDate() + (text === 'yesterday' ? -1 : text === 'tomorrow' ? 1 : 0));
    return {
      date: jobDateISO(base),
      approximate: false
    };
  }
  const relative = text.match(/^(?:posted\s+)?(in\s+)?(\d{1,4})\s*(\+)?\s*(days?|d|weeks?|w|months?|mo)(?:\s+(ago))?$/);
  if (!relative || (relative[1] && (relative[3] || relative[5]))) return null;
  const count = Number(relative[2]);
  const direction = relative[1] ? 1 : -1;
  if (/^(?:months?|mo)$/.test(relative[4])) {
    const day = base.getDate();
    base.setDate(1);
    base.setMonth(base.getMonth() + direction * count);
    const last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    base.setDate(Math.min(day, last));
  } else base.setDate(base.getDate() + direction * count * (/^(?:weeks?|w)$/.test(relative[4]) ? 7 : 1));
  return {
    date: jobDateISO(base),
    approximate: !!relative[3]
  };
}

const optionalAssets = new Map();

function loadOptionalAsset(url) {
  if (optionalAssets.has(url)) return optionalAssets.get(url);
  const loaded = new Promise((resolve, reject) => {
    const stylesheet = url.endsWith('.css');
    const asset = document.createElement(stylesheet ? 'link' : 'script');
    if (stylesheet) {
      asset.rel = 'stylesheet';
      asset.href = url;
    } else {
      asset.src = url;
    }
    asset.onload = resolve;
    asset.onerror = () => {
      optionalAssets.delete(url);
      asset.remove();
      reject(new Error(`Could not load ${url}`));
    };
    document.head.append(asset);
  });
  optionalAssets.set(url, loaded);
  return loaded;
}

/* Shared modal entry point; keep loading and focus behavior here so callers use the same lifecycle. */
function openModal(id) {
  document.getElementById(id).classList.add('open');
  document.getElementById(id).setAttribute('aria-hidden', 'false');
  document.getElementById(id).querySelectorAll('.modal-body').forEach(body => {
    body.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant'
    });
  });
}

function closeModal(id) {
  if (id === 'modal-document-preview' && typeof closeVaultPreview === 'function') closeVaultPreview();
  document.getElementById(id).classList.remove('open');
  document.getElementById(id).setAttribute('aria-hidden', 'true');
}

let dayModalContext = null;

function openDayModal(label, ids) {
  dayModalContext = {
    label,
    ids
  };
  document.getElementById('day-modal-title').textContent = label;
  const dayJobs = ids.map(id => state.jobs.find(j => j.id === id)).filter(Boolean);
  const el = document.getElementById('day-modal-jobs');
  el.innerHTML = dayJobs.map(job => {
    const cls = fitBadgeClass(job.fitScore);
    const lbl = fitBadgeLabel(job.fitScore);
    return `
      <div class="day-modal-job" data-job-id="${job.id}">
        <div class="day-modal-job-info">
          <div class="day-modal-job-role">${jobDepartmentBadge(job, true)} ${escHtml(job.role)}</div>
          <div class="day-modal-job-company">${escHtml(job.company)}${job.location ? ' · ' + escHtml(job.location) : ''}</div>
        </div>
        <div class="day-modal-job-badges">
          <span class="stage-badge stage-${job.stage}">${STAGE_LABELS[job.stage]}</span>
          <span class="fit-badge ${cls}">${lbl}</span>
        </div>
      </div>`;
  }).join('');
  el.querySelectorAll('.day-modal-job').forEach(item => {
    item.addEventListener('click', () => {
      closeModal('modal-day');
      openJobDetail(item.dataset.jobId);
    });
  });
  openModal('modal-day');
}

/* ══════════════════════════════════════════════════════════
   NAVIGATION
   ══════════════════════════════════════════════════════════ */
const VIEW_TITLES = {
  dashboard: 'Dashboard',
  board: 'Job Board',
  profile: 'My Profile',
  learning: 'Learning Hub',
  resume: 'Resume Hub',
  calendar: 'Calendar & Activity',
  contacts: 'Network & Contacts',
  analytics: 'Analytics',
  goals: 'Goals',
};
const TOPBAR_ACTIONS = {
  dashboard: true,
  board: true,
  profile: false,
  learning: false,
  resume: false,
  calendar: true,
  contacts: false,
  analytics: false,
  goals: false,
};

function navigate(view) {
  state.activeView = view;
  document.getElementById('mobile-more').open = false;

  document.querySelectorAll('.view').forEach(v => {
    v.classList.remove('active');
    v.classList.remove('view-enter');
  });

  const target = document.getElementById(`view-${view}`);
  target.classList.add('active');

  document.querySelectorAll('.nav-link').forEach(a => {
    a.classList.toggle('active', a.dataset.view === view);
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  document.getElementById('topbar-title').textContent = VIEW_TITLES[view];
  const actionBtn = document.getElementById('topbar-action');
  if (view === 'contacts') {
    actionBtn.style.display = '';
    actionBtn.dataset.action = 'add-contact';
    actionBtn.textContent = '+ Add Contact';
  } else if (view === 'goals') {
    actionBtn.style.display = '';
    actionBtn.dataset.action = 'add-goal';
    actionBtn.textContent = '+ Add Goal';
  } else {
    actionBtn.style.display = TOPBAR_ACTIONS[view] ? '' : 'none';
    actionBtn.dataset.action = 'add-job';
    actionBtn.textContent = '+ Add Job';
  }

  if (!compactWorkspace ?.matches) {
    void target.offsetWidth;
    target.classList.add('view-enter');
  }
  renderView(view);
  if (typeof updateGettingStarted === 'function') updateGettingStarted();
  // Views share the document scroller, so reset after the new content renders.
  window.scrollTo({
    top: 0,
    left: 0,
    behavior: 'instant'
  });
}

function renderView(view) {
  if (view === 'dashboard') renderDashboard();
  if (view === 'board') renderBoard();
  if (view === 'profile') renderProfile();
  if (view === 'learning') renderLearning();
  if (view === 'resume') renderResume();
  if (view === 'calendar') renderCalendarView();
  if (view === 'contacts') renderContacts();
  if (view === 'analytics') renderAnalytics();
  if (view === 'goals') renderGoals();
}


function escHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* Link plain web addresses before skill highlighting, so URL paths and href
   attributes cannot be split by keyword markup. Stored posting text is unchanged. */
function linkJobDescriptionText(text, matched = [], missing = []) {
  const value = String(text || '');
  let html = '', position = 0;
  const links = /(?:https?:\/\/|www\.)[^\s<>"\u0000-\u001f]+/gi;
  for (const match of value.matchAll(links)) {
    if (match.index && /[a-z0-9_@/.-]/i.test(value[match.index - 1])) continue;
    if (/(?:javascript|data|vbscript):\s*$/i.test(value.slice(0, match.index))) continue;
    let label = match[0];
    // Sentence punctuation and surrounding brackets are not part of the URL.
    // Keep balanced parentheses used in real paths, such as /wiki/Role_(job).
    let previous;
    do {
      previous = label;
      label = label.replace(/[.,;:!?'\u2019\u201d\u00bb]+$/, '');
      for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']]) {
        while (label.endsWith(close) && label.split(close).length > label.split(open).length) label = label.slice(0, -1);
      }
    } while (previous !== label);
    let url;
    try { url = new URL(/^www\./i.test(label) ? 'https://' + label : label); }
    catch { continue; }
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) continue;
    html += highlightJobDescription(value.slice(position, match.index), matched, missing);
    html += `<a class="job-description-link" href="${escHtml(url.href)}" target="_blank" rel="noopener noreferrer" title="Open link in a new tab">${escHtml(label)}</a>`;
    position = match.index + label.length;
  }
  return html + highlightJobDescription(value.slice(position), matched, missing);
}

/* Build paragraphs and lists from plain posting text with safe links and highlights. */
function formatJobDescription(text, matched = [], missing = []) {
  const lines = String(text || 'No description provided.').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let paragraph = [];
  let items = [];
  let listType = '';
  const highlight = value => linkJobDescriptionText(value, matched, missing);
  const flushParagraph = () => {
    if (paragraph.length) blocks.push(`<p>${paragraph.map(highlight).join('<br>')}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (items.length) blocks.push(`<${listType}>${items.map(item => `<li>${highlight(item)}</li>`).join('')}</${listType}>`);
    items = [];
    listType = '';
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const bullet = line.match(/^(?:[-*•●▪◦]\s+|\d+[.)]\s+)(.+)$/);
    if (bullet) {
      flushParagraph();
      const type = /^\d/.test(line) ? 'ol' : 'ul';
      if (listType && listType !== type) flushList();
      listType = type;
      items.push(bullet[1]);
      continue;
    }
    flushList();
    const heading = line.length <= 90 && (
      /:$/.test(line) ||
      /^(?:about (?:us|you|the (?:role|company|job|team))|(?:key |your )?responsibilities|(?:required |preferred |minimum |basic )?qualifications|requirements|benefits|(?:compensation|salary)(?: and benefits)?|what (?:you(?:'ll| will) do|we offer|we(?:'re| are) looking for)|job (?:summary|description)|overview)$/i.test(line) ||
      (/[A-Z]/.test(line) && line === line.toUpperCase() && !/[.!?]$/.test(line))
    );
    if (heading) {
      flushParagraph();
      blocks.push(`<h4>${highlight(line)}</h4>`);
    } else {
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return blocks.join('');
}

/* Escape listing content before introducing the app-owned keyword highlight markup. */
function highlightJobDescription(text, matched, missing) {
  if (!text) return '';
  if (!matched.length && !missing.length) return escHtml(text);

  // Build list of skills with their CSS class, longest first to avoid partial overlaps
  const allSkills = [
    ...matched.map(s => ({
      s: s.toLowerCase(),
      cls: 'kw-match'
    })),
    ...missing.map(s => ({
      s: s.toLowerCase(),
      cls: 'kw-gap'
    })),
  ];
  allSkills.sort((a, b) => b.s.length - a.s.length);

  const marks = [];

  for (const {
      s,
      cls
    } of allSkills) {
    const re = new RegExp(_skillRegex(s).source, 'gi');
    let m;
    while ((m = re.exec(text)) !== null) {
      if (!isSkillOccurrence(text, s, m.index, m[0].length)) continue;
      if (isNegatedSkillOccurrence(text.slice(0, m.index), text.slice(m.index + m[0].length))) continue;
      const start = m.index;
      const end = start + m[0].length;
      const overlap = marks.some(mk => mk.start < end && mk.end > start);
      if (!overlap) marks.push({
        start,
        end,
        cls
      });
    }
  }

  marks.sort((a, b) => a.start - b.start);

  let html = '';
  let pos = 0;
  for (const m of marks) {
    if (m.start > pos) html += escHtml(text.slice(pos, m.start));
    html += `<mark class="${m.cls}">${escHtml(text.slice(m.start, m.end))}</mark>`;
    pos = m.end;
  }
  if (pos < text.length) html += escHtml(text.slice(pos));
  return html;
}

function extractBenefitsEvidence(text) {
  // Keep the original wording (amounts, eligibility, and exclusions), not guesses.
  return String(text || '').split(/\n|(?<=[.!?])\s+/)
    .map(line => line.trim()).filter(line => line && !/^https?:\/\/\S+$/i.test(line) && parseBenefits(line.replace(/https?:\/\/\S+/gi, '')).length)
    .filter((line, index, lines) => lines.indexOf(line) === index).join('\n');
}

function findBenefitsPageLinks(text) {
  const links = [];
  for (const line of String(text || '').split('\n')) {
    if (!/benefits|perks|total.rewards/i.test(line)) continue;
    for (const match of line.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
      const url = match[0].replace(/[),.;\]]+$/, '');
      if (!links.includes(url)) links.push(url);
    }
  }
  return links;
}

function parseBenefits(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  // Keep negation within a sentence/bullet or contrast clause. Specific matches
  // claim their text spans before generic patterns, without hiding separate perks.
  const clauses = text.replace(/[\u2010-\u2015]/g, '-').split(/[\n\r;.!?•]+|\b(?:but|however|yet)\b/i).filter(Boolean);
  const MAP = [
    [/\b(?:signing|sign[-\s]?on)\s*bonus\b/i, 'Signing Bonus'],
    [/\bunlimited\s*(?:pto|paid\s*time\s*off|vacation)\b/i, 'Unlimited PTO'],
    [/\bpto\b|\bpaid\s*time\s*off\b|\bpaid\s*vacation\b/i, 'PTO'],
    [/\b(?:performance|annual|quarterly)\s*bonus\b/i, 'Performance Bonus'],
    [/\bbonus\b/i, 'Bonus'],
    [/\bhealth\s*(?:insurance|coverage|benefits|plans?)\b|\bmedical(?:\s*(?:insurance|coverage|benefits|plans?))?\b/i, 'Health Insurance'],
    [/\bdental(?:\s*(?:insurance|coverage|plans?|care|benefits))?\b/i, 'Dental'],
    [/\bvision(?:\s*(?:insurance|coverage|plans?|care|benefits))?\b/i, 'Vision'],
    [/\b(?:401\s*\(?\s*k\s*\)?|403\s*\(?\s*b\s*\)?)(?!\w)|\bretirement\s*(?:plans?|savings|benefits)\b|\bpension\b/i, '401k / Retirement'],
    [/\bequity(?:\s*(?:compensation|grants?|awards?|package|incentives?))?\b|\bstock\s*(?:options?|grants?|awards?)\b|\brsus?\b|\bespp\b/i, 'Equity'],
    [/\bpaid\s*holidays?\b/i, 'Paid Holidays'],
    [/sick\s*(days?|leave|time)/i, 'Sick Leave'],
    [/parental\s*(leave|benefits)|maternity\s*leave|paternity\s*leave/i, 'Parental Leave'],
    [/\bwork\s*from\s*home\b|\bremote\s*work\b|\bfully\s*remote\b|\bwfh\b/i, 'Remote Work'],
    [/flexible\s*(hours?|schedule|work(ing)?\s*hours?)/i, 'Flexible Hours'],
    [/life\s*insurance/i, 'Life Insurance'],
    [/disability\s*(insurance|coverage|benefits)/i, 'Disability Insurance'],
    [/\bhsa\b|\bfsa\b|health\s*savings\s*account|flexible\s*spending/i, 'HSA / FSA'],
    [/tuition\s*(reimbursement|assistance|benefit)|education\s*(reimbursement|stipend|assistance)|learning\s*stipend/i, 'Education Stipend'],
    [/professional\s*development|career\s*development|training\s*(budget|allowance)/i, 'Prof. Development'],
    [/gym\s*(membership|subsidy|reimbursement)|fitness\s*(benefit|allowance|stipend)|wellness\s*(benefit|program|stipend)/i, 'Wellness / Gym'],
    [/\bcommuter\s*(?:benefits?|allowance)\b|\btransit\s*(?:benefits?|pass|allowance)\b|\b(?:free|paid|subsidized)\s*parking\b|\bparking\s*(?:allowance|reimbursement|provided)\b/i, 'Commuter Benefits'],
    [/relocation\s*(assistance|package|reimbursement)/i, 'Relocation'],
    [/free\s*(lunch|meals?|snacks?|food|breakfast)|catered\s*(lunch|meals?)|meal\s*(allowance|stipend)/i, 'Free Food'],
    [/home\s*office\s*(stipend|allowance|setup|reimbursement)|equipment\s*(stipend|allowance|provided)/i, 'Home Office Stipend'],
    [/mental\s*health\s*(benefits?|support|coverage|days?)/i, 'Mental Health'],
    [/childcare|child\s*care|dependent\s*care/i, 'Childcare'],
    [/volunteer\s*(time|days?|hours?|opportunities)/i, 'Volunteer Time'],
  ];

  const found = new Set();
  const occupied = clauses.map(() => []);
  for (const [pattern, label] of MAP) {
    clauses.forEach((clause, clauseIndex) => {
      for (const match of clause.matchAll(new RegExp(pattern.source, 'gi'))) {
        const start = match.index;
        const end = start + match[0].length;
        if (occupied[clauseIndex].some(span => start >= span.start && end <= span.end)) continue;
        const before = clause.slice(0, start);
        const after = clause.slice(end);
        // A fresh explicit offer starts a positive clause after an earlier exclusion.
        const prefix = before.split(/\b(?:we\s+(?:offer|provide|include)|you\s+(?:receive|get))\b/i).pop();
        const negativePrefix = /\b(?:no(?![-\s]+(?:cost|charge|waiting\s*period|deductible|co-?pay|experience|limit|cap)\b)|without|not(?!\s+only\b)|never)\b/i.test(prefix);
        const negativeSuffix = /^(?:\s*[,/&]?\s*(?:and\s+|or\s+)?(?:medical|dental|vision)(?:\s+(?:insurance|coverage|benefits|plans?))?)*\s*[,(:-]?\s*(?:(?:is|are|will\s*be)\s+)?(?:not\s+(?:offered|provided|available|included|covered|eligible)|unavailable|excluded)\b/i.test(after);
        if (negativePrefix || negativeSuffix) continue;
        // Standalone medical/dental/vision needs a coverage context or a short list.
        if (/^(?:medical|dental|vision)$/i.test(match[0])) {
          const coverageContext = /\b(?:insurance|coverage|benefits?|plans?|package|offer|provide)\b/i.test(clause);
          const bundledCoverage = /\b(?:medical(?:\s*[,/&]\s*|\s+(?:and\s+)?)dental|dental(?:\s*[,/&]\s*|\s+(?:and\s+)?)vision)\b/i.test(clause);
          const standalone = /^\s*(?:[-*]\s*)?(?:medical|dental|vision)\s*$/i.test(clause);
          if (!coverageContext && !bundledCoverage && !standalone) continue;
        }
        if (label === 'Equity' && /^equity$/i.test(match[0])) {
          // Compensation equity is distinct from pay equity, DEI, or accounting.
          if (/\b(?:diversity|inclusion|equality|pay\s+equity|equity\s+research|equity\s+markets?|private\s+equity|shareholders?['’]?\s+equity)\b/i.test(clause)) continue;
          if (!/\b(?:benefits?|compensation|stock|salary|offer|package)\b/i.test(clause) && !/^\s*(?:[-*]\s*)?equity\s*$/i.test(clause)) continue;
        }
        found.add(label);
        occupied[clauseIndex].push({
          start,
          end
        });
      }
    });
  }
  return [...found];
}
/* ── SKILL NAME NORMALIZER ────────────────────────────────── */
const SKILL_CANONICAL = {
  // Languages
  'javascript': 'JavaScript',
  'typescript': 'TypeScript',
  'python': 'Python',
  'java': 'Java',
  'kotlin': 'Kotlin',
  'swift': 'Swift',
  'go': 'Go',
  'golang': 'Go',
  'rust': 'Rust',
  'c++': 'C++',
  'c#': 'C#',
  'ruby': 'Ruby',
  'php': 'PHP',
  'scala': 'Scala',
  'r': 'R',
  'dart': 'Dart',
  'elixir': 'Elixir',
  'clojure': 'Clojure',
  'haskell': 'Haskell',
  'perl': 'Perl',
  'lua': 'Lua',
  'objective-c': 'Objective-C',
  'vba': 'VBA',
  'cobol': 'COBOL',
  'fortran': 'Fortran',
  // Frontend
  'react': 'React',
  'vue': 'Vue',
  'vuejs': 'Vue.js',
  'angular': 'Angular',
  'svelte': 'Svelte',
  'nextjs': 'Next.js',
  'next.js': 'Next.js',
  'nuxtjs': 'Nuxt.js',
  'nuxt.js': 'Nuxt.js',
  'html': 'HTML',
  'css': 'CSS',
  'sass': 'Sass',
  'scss': 'SCSS',
  'less': 'Less',
  'tailwind': 'Tailwind CSS',
  'tailwindcss': 'Tailwind CSS',
  'bootstrap': 'Bootstrap',
  'webpack': 'Webpack',
  'vite': 'Vite',
  'babel': 'Babel',
  'jquery': 'jQuery',
  'redux': 'Redux',
  'zustand': 'Zustand',
  'mobx': 'MobX',
  'graphql': 'GraphQL',
  'storybook': 'Storybook',
  // Backend
  'nodejs': 'Node.js',
  'node.js': 'Node.js',
  'node': 'Node.js',
  'express': 'Express',
  'expressjs': 'Express',
  'fastapi': 'FastAPI',
  'django': 'Django',
  'flask': 'Flask',
  'rails': 'Rails',
  'spring': 'Spring',
  'laravel': 'Laravel',
  'nestjs': 'NestJS',
  'nest.js': 'NestJS',
  'asp.net': 'ASP.NET',
  'dotnet': '.NET',
  '.net': '.NET',
  'rest': 'REST',
  'restful': 'RESTful',
  'grpc': 'gRPC',
  'websocket': 'WebSocket',
  'websockets': 'WebSockets',
  'oauth': 'OAuth',
  'oauth2': 'OAuth2',
  'jwt': 'JWT',
  // Databases
  'sql': 'SQL',
  'mysql': 'MySQL',
  'postgresql': 'PostgreSQL',
  'postgres': 'PostgreSQL',
  'relational database': 'Relational Databases',
  'relational databases': 'Relational Databases',
  'rdbms': 'RDBMS',
  'database design': 'Database Design',
  'database management': 'Database Management',
  'database administration': 'Database Administration',
  'stored procedures': 'Stored Procedures',
  'query optimization': 'Query Optimization',
  'sql joins': 'SQL Joins',
  'joins': 'SQL Joins',
  'database indexing': 'Database Indexing',
  'indexes': 'Database Indexing',
  'normalization': 'Database Normalization',
  'database normalization': 'Database Normalization',
  'data modeling': 'Data Modeling',
  'etl': 'ETL',
  'mongodb': 'MongoDB',
  'mongo': 'MongoDB',
  'sqlite': 'SQLite',
  'redis': 'Redis',
  'elasticsearch': 'Elasticsearch',
  'cassandra': 'Cassandra',
  'dynamodb': 'DynamoDB',
  'firebase': 'Firebase',
  'supabase': 'Supabase',
  'prisma': 'Prisma',
  'sequelize': 'Sequelize',
  'typeorm': 'TypeORM',
  'mssql': 'MSSQL',
  'mariadb': 'MariaDB',
  'couchdb': 'CouchDB',
  'neo4j': 'Neo4j',
  // Cloud / DevOps
  'aws': 'AWS',
  'azure': 'Azure',
  'google cloud': 'Google Cloud',
  'google cloud platform': 'Google Cloud Platform',
  'gcp': 'GCP',
  'cloud sql': 'Cloud SQL',
  'bigquery': 'BigQuery',
  'cloud run': 'Cloud Run',
  'cloud functions': 'Cloud Functions',
  'cloud storage': 'Cloud Storage',
  'pub/sub': 'Pub/Sub',
  'pubsub': 'Pub/Sub',
  'dataflow': 'Dataflow',
  'dataproc': 'Dataproc',
  'docker': 'Docker',
  'kubernetes': 'Kubernetes',
  'k8s': 'Kubernetes',
  'terraform': 'Terraform',
  'ansible': 'Ansible',
  'jenkins': 'Jenkins',
  'github': 'GitHub',
  'gitlab': 'GitLab',
  'bitbucket': 'Bitbucket',
  'ci/cd': 'CI/CD',
  'cicd': 'CI/CD',
  'linux': 'Linux',
  'unix': 'Unix',
  'bash': 'Bash',
  'nginx': 'Nginx',
  'apache': 'Apache',
  'serverless': 'Serverless',
  'lambda': 'Lambda',
  'ec2': 'EC2',
  's3': 'S3',
  'cloudwatch': 'CloudWatch',
  'cloudfront': 'CloudFront',
  'heroku': 'Heroku',
  'vercel': 'Vercel',
  'netlify': 'Netlify',
  'digitalocean': 'DigitalOcean',
  // Mobile
  'react native': 'React Native',
  'flutter': 'Flutter',
  'android': 'Android',
  'ios': 'iOS',
  'xcode': 'Xcode',
  'swiftui': 'SwiftUI',
  // Data / ML / AI
  'machine learning': 'Machine Learning',
  'deep learning': 'Deep Learning',
  'tensorflow': 'TensorFlow',
  'pytorch': 'PyTorch',
  'keras': 'Keras',
  'pandas': 'Pandas',
  'numpy': 'NumPy',
  'scipy': 'SciPy',
  'scikit-learn': 'scikit-learn',
  'sklearn': 'scikit-learn',
  'spark': 'Spark',
  'hadoop': 'Hadoop',
  'data science': 'Data Science',
  'data analysis': 'Data Analysis',
  'data engineering': 'Data Engineering',
  'nlp': 'NLP',
  'computer vision': 'Computer Vision',
  'llm': 'LLM',
  'llms': 'LLMs',
  'openai': 'OpenAI',
  'chatgpt': 'ChatGPT',
  'chat gpt': 'ChatGPT',
  'gpt': 'GPT',
  'gpt-4': 'GPT-4',
  'gpt-3': 'GPT-3',
  'gpt4': 'GPT-4',
  'gpt3': 'GPT-3',
  'claude': 'Claude',
  'claude ai': 'Claude AI',
  'anthropic': 'Anthropic',
  'gemini': 'Gemini',
  'google gemini': 'Google Gemini',
  'bard': 'Bard',
  'copilot': 'Copilot',
  'github copilot': 'GitHub Copilot',
  'microsoft copilot': 'Microsoft Copilot',
  'midjourney': 'Midjourney',
  'stable diffusion': 'Stable Diffusion',
  'dall-e': 'DALL-E',
  'dalle': 'DALL-E',
  'dall·e': 'DALL-E',
  'whisper': 'Whisper',
  'perplexity': 'Perplexity',
  'mistral': 'Mistral',
  'llama': 'LLaMA',
  'llama 2': 'LLaMA 2',
  'llama 3': 'LLaMA 3',
  'ollama': 'Ollama',
  'langchain': 'LangChain',
  'llamaindex': 'LlamaIndex',
  'llama index': 'LlamaIndex',
  'langgraph': 'LangGraph',
  'autogpt': 'AutoGPT',
  'crewai': 'CrewAI',
  'crew ai': 'CrewAI',
  'prompt engineering': 'Prompt Engineering',
  'rag': 'RAG',
  'retrieval augmented generation': 'Retrieval-Augmented Generation',
  'fine-tuning': 'Fine-Tuning',
  'finetuning': 'Fine-Tuning',
  'ai tools': 'AI Tools',
  'generative ai': 'Generative AI',
  'gen ai': 'Generative AI',
  'genai': 'Generative AI',
  'huggingface': 'Hugging Face',
  'hugging face': 'Hugging Face',
  'tableau': 'Tableau',
  'powerbi': 'Power BI',
  'power bi': 'Power BI',
  'looker': 'Looker',
  'dbt': 'dbt',
  // Tools & Practices
  'git': 'Git',
  'agile': 'Agile',
  'scrum': 'Scrum',
  'jira': 'Jira',
  'figma': 'Figma',
  'photoshop': 'Photoshop',
  'illustrator': 'Illustrator',
  'sketch': 'Sketch',
  'jest': 'Jest',
  'pytest': 'Pytest',
  'cypress': 'Cypress',
  'selenium': 'Selenium',
  'tdd': 'TDD',
  'bdd': 'BDD',
  'microservices': 'Microservices',
  'api': 'API',
  'restapi': 'REST API',
  'rest api': 'REST API',
  'graphql api': 'GraphQL API',
  'postman': 'Postman',
  'swagger': 'Swagger',
  'openapi': 'OpenAPI',
  'sonarqube': 'SonarQube',
  'datadog': 'Datadog',
  'splunk': 'Splunk',
  'sentry': 'Sentry',
  'prometheus': 'Prometheus',
  'grafana': 'Grafana',
  'rabbitmq': 'RabbitMQ',
  'kafka': 'Kafka',
  'celery': 'Celery',
  'redis queue': 'Redis Queue',
  'sass/scss': 'Sass/SCSS',
  'ui': 'UI',
  'ux': 'UX',
  'ui/ux': 'UI/UX',
  // Business / IT Operations
  'data entry': 'Data Entry',
  'administrative support': 'Administrative Support',
  'records management': 'Records Management',
  'excel': 'Microsoft Excel',
  'microsoft excel': 'Microsoft Excel',
  'ms excel': 'Microsoft Excel',
  'microsoft office': 'Microsoft Office',
  'ms office': 'Microsoft Office',
  'office 365': 'Office 365',
  'basic computer proficiency': 'Basic Computer Proficiency',
  'computer proficiency': 'Computer Proficiency',
  'computer operator': 'Computer Operator',
  'computer operations': 'Computer Operations',
  'statewide financial system': 'Statewide Financial System',
  'sfs': 'Statewide Financial System',
};

function normalizeSkillName(raw) {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (SKILL_CANONICAL[lower]) return SKILL_CANONICAL[lower];
  // Title-case: capitalize first letter of each word
  return trimmed.replace(/\b\w/g, c => c.toUpperCase());
}
// Title metadata is deliberately conservative: numbers must follow a role or a level label.
/* Read seniority, job type, and work arrangement from title evidence without treating unrelated numbers as levels. */
function parseRoleMetadata(role) {
  const text = String(role || '').replace(/[–—]/g, '-');
  const result = {
    seniority: '',
    jobType: '',
    workType: ''
  };
  const ranks = [
    ['Staff', /\b(?:staff|principal|distinguished)\b/i],
    ['Lead', /\blead\b/i],
    ['Senior', /\b(?:senior|sr)\b/i],
    ['Junior', /\b(?:junior|jr)\b/i],
    ['Entry Level', /\b(?:entry[ -]?level|new[ -]?grad|graduate)\b/i],
    ['Mid-Level', /\b(?:mid[ -]?level|intermediate)\b/i],
    ['Internship', /\bintern(?:ship)?\b/i]
  ];
  result.seniority = ranks.find(([, pattern]) => pattern.test(text)) ?.[0] || '';
  if (!result.seniority) {
    const level = text.match(/\b(?:level|engineer|developer|analyst|designer|technician|specialist|swe|sde)\s*[-:]?\s*(?:\(\s*)?(IV|III|II|I|[1-4])\b(?!\s*(?:days?|years?|months?|hours?|weeks?)\b)/i);
    if (level) result.seniority = {
      I: 'Entry Level',
      1: 'Entry Level',
      II: 'Mid-Level',
      2: 'Mid-Level',
      III: 'Senior',
      3: 'Senior',
      IV: 'Lead',
      4: 'Lead'
    } [level[1].toUpperCase()];
  }
  const types = [
    ['Contract-to-hire', /\b(?:contract|temp)[\s-]+to[\s-]+(?:hire|perm(?:anent)?)\b|\bC2H\b/i],
    ['Contract', /\bcontract(?:or|ual)?\b/i],
    ['Temporary', /\btemp(?:orary)?\b/i],
    ['Internship', /\bintern(?:ship)?\b/i],
    ['Freelance', /\bfreelanc(?:e|er)\b/i],
    ['Part-time', /\bpart[ -]?time\b/i],
    ['Full-time', /\bfull[ -]?time\b/i]
  ];
  result.jobType = types.find(([, pattern]) => pattern.test(text)) ?.[0] || '';
  const work = [
    ['Hybrid', /\bhybrid\b/i],
    ['Remote', /\b(?:remote|wfh|work[ -]from[ -]home)\b/i],
    ['On-site', /\b(?:on[ -]?site|in[ -]office|in[ -]person)\b/i]
  ].filter(([, pattern]) => pattern.test(text));
  if (work.length === 1 && !/\b(?:not|no|non)[ -]+(?:remote|hybrid|wfh|on[ -]?site)\b/i.test(text)) result.workType = work[0][0];
  return result;
}

function splitLegacyJobLocations(location) {
  if (!location) return [];
  // Always split on ;
  // Only split on , if there are 3+ comma-separated segments
  // (e.g. "Austin, TX" → 2 parts → keep as one; "Austin, TX, Seattle, WA" → 4 parts → split pairs)
  let parts = location.split(';').map(s => s.trim()).filter(Boolean);
  const result = [];
  for (const part of parts) {
    const byComma = part.split(',').map(s => s.trim()).filter(Boolean);
    if (byComma.length >= 4) {
      // Pair them up: ["Austin", "TX", "Seattle", "WA"] → ["Austin, TX", "Seattle, WA"]
      for (let i = 0; i < byComma.length - 1; i += 2) {
        result.push(`${byComma[i]}, ${byComma[i + 1]}`);
      }
      // If odd count, push last segment alone
      if (byComma.length % 2 !== 0) result.push(byComma[byComma.length - 1]);
    } else {
      result.push(part);
    }
  }
  return result;
}

function getJobLocations(job) {
  if (!job) return [];
  const locations = Array.isArray(job.additionalLocations)
    ? [job.location, ...job.additionalLocations]
    : splitLegacyJobLocations(job.location);
  return normalizeJobLocations(locations);
}

/* Trim and deduplicate locations without changing their order; the first location remains primary. */
function normalizeJobLocations(locations) {
  const seen = new Set();
  return locations.filter(location => typeof location === 'string').map(location => location.trim()).filter(location => {
    const key = location.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function jobLocationText(job) {
  return Array.isArray(job.additionalLocations) ? getJobLocations(job).join('; ') : job.location || '';
}
/* Copy plain application text and leave it selected if clipboard access is blocked. */
async function copyApplicationText(text, label) {
  if (!text || !text.trim()) return toast(`No ${label.toLowerCase()} to copy.`, 'error');
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} copied.`);
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('aria-label', `${label} — select and copy manually`);
    field.readOnly = true;
    const host = document.activeElement?.closest('.modal') || document.body;
    host.appendChild(field);
    field.focus();
    field.select();
    field.addEventListener('blur', () => field.remove(), { once: true });
    toast('Clipboard unavailable. Copy the selected text manually.', 'error');
  }
}
