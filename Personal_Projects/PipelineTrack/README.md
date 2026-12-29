# PipelineTrack

A personal job search companion built to take the chaos out of hunting for work. Track every application, measure your skill fit, polish your resume, and close your gaps — all in one place, no account required.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-View%20Site-%2300bfa5?style=for-the-badge)](https://jordan721.github.io/Development-Showcase/Personal_Projects/PipelineTrack/index.html)
![No Sign-up](https://img.shields.io/badge/No%20Sign--up-Required-4ade80?style=for-the-badge)
![Browser Based](https://img.shields.io/badge/Browser-Based-60a5fa?style=for-the-badge)
![Local Storage](https://img.shields.io/badge/Records-Stored%20Locally-a78bfa?style=for-the-badge)
![Themes](https://img.shields.io/badge/5%20Themes-Dark%20%7C%20Light%20%7C%20Midnight%20%7C%20Sunset%20%7C%20Ocean-f59e0b?style=for-the-badge)

> **Field coverage:** Track applications in any field. Built-in skills cover Tech, Business, Customer Experience, Healthcare, Education, Legal, Construction, Skilled Trades, Design, Product, and Supply Chain. Custom profile skills also participate in matching. Learning resources include curated courses where available and course searches for other skill gaps.

---

## ⚡ At a Glance

Job parsing distinguishes required, preferred, and unspecified skill mentions, groups equivalent names (such as Go/Golang and AWS/Amazon Web Services), and filters negated requirements and company/benefits sections. Required skills receive twice the normal weight; preferred skills receive half. Experience requirements are shown separately for review and do not affect fit scores.

Requirements are grouped by priority, with profile matches and expandable source wording. Explicit alternatives such as “Python or Java” count as one choice in fit scoring; a separate required mention still counts independently. The parser also handles numbered bullets, Markdown headings, and mixed wording such as “Python required, AWS preferred.”

Open a job's **Requirements** tab beside Details and History to inspect source wording, priority counts, and experience requirements. Dismiss incorrect skills from their review cards or with the skill badges' × buttons; dismissals persist through reanalysis and can be restored in Requirements. Use D/H/R or the arrow keys on the tabs to navigate. The fit panel scrolls independently for long skill lists. These rules use wording and section headings, so review unusual postings. Parser regression tests run with `node --test tests/job-parsing.test.cjs` from this directory.

| Feature | What it does |
|---|---|
| ◈ Dashboard | Stats, clickable streak timeline, pipeline health, conversion funnel, weekly velocity, upcoming deadlines, skill gaps, and weekly summary |
| 📋 Job Board | Searchable job list on phones and a 9-stage board with columns, action queue, table, timeline, and map views on wider screens |
| 📅 Calendar & Activity | Month/week/year and Agenda views, draggable dates, detailed day views, upcoming agenda, and five recent jobs |
| 🤝 Network | Contact cards, due follow-ups, and quick actions to record conversations |
| 🎯 Goals | Weekly/monthly targets with live progress, calendar-based pace, action buttons, recorded history, and a 28-day activity heatmap |
| 📊 Analytics | Search snapshot, six metrics, animated pipeline ring and activity chart, and clickable company/skill/category comparisons |
| 👤 My Profile | Profile foundations, skills, credentials, labeled professional links, reusable templates, skill coverage, and backups |
| 📄 Resume Hub | Library overview, section shortcuts, resume scanning and review, writing polish, and resume/cover-letter vaults |
| 🧠 Learning Hub | Job-focused learning plans, skill search, saved resources, and progress filters |
| ✉ Reviewed email updates | Paste correspondence, review the suggested outcome, and record it against an existing job |

---

## 💡 Why I Built This

Job searching is overwhelming — dozens of tabs, spreadsheets, and sticky notes just to track where you applied and what happened next.

I built PipelineTrack to solve that. One tool to track every job, score your skill fit honestly, surface what you're missing and where to learn it, and put your best resume forward — entirely in the browser, no sign-up, no backend.

---

## Reviewed application emails

Choose **Job Board → Review an email**, or open job details and choose **Review email**. Select the existing opportunity, paste the subject and relevant message, then choose **Review message**. Review the matched wording and confirm the message type before applying.

Receipts, screening calls, interviews, offers received, offers accepted, employer rejections (**Not Selected**), and applicant declines/withdrawals (**Declined**) are separate message types. Suggestions use wording rules; mixed, conditional, or unrecognized wording needs manual selection. The app does not connect to an inbox or verify the sender.

- Duplicate normalized messages for the same job are blocked, including after reload.
- An old receipt preserves a later stage or outcome. A same-stage email is recorded without a duplicate stage change.
- Changing a closed, accepted, or conflicting outcome needs explicit acknowledgement. Offer acceptance is a decision attached to Offer, rather than another pipeline stage.
- Email text is stored locally with that job, included in JSON backups, and visible under **Reviewed email history** in its details. Recorded timestamps describe when you saved the update, not an inferred email or application date. CSV is a summary, not a correspondence backup.

## Application resume copies

New jobs with a supported vault resume selected save an independent application copy. Open job Details → Resume used to view or download it, even after the vault file is renamed or deleted. Editing a job or selecting another vault resume preserves the saved copy; use **Replace copy from linked resume** to deliberately replace it after confirmation.

Older applications do not automatically capture today's vault file. Verify the linked document, then choose **Capture application copy**. This records the file you confirm now, rather than verifying a historical submission. Browser storage shares identical resume file contents across applications and the vault while preserving each application's saved name and version. Removing a vault file keeps bytes still needed by application copies. Existing inline copies are compacted when the workspace loads or saves, without deleting documents. Full JSON backups remain self-contained and include complete application copies; CSV does not contain documents. Unique files and other workspace records still count toward the browser's storage limit.

### Recover and reconnect resumes

Open **Resume Hub → Resume Vault → Recover resumes & reconnect applications**. **Recover & restore missing links** restores a file that still exists in saved application copies and reconnects jobs with missing vault links. Identical vault files are reused; existing saved copies and valid links to other versions are preserved. If a file is gone from both the vault and every application copy, upload it again.

To review associations for uploaded resumes, choose a vault file and **Read resume & review jobs**. The app reads PDF, DOCX, or TXT content in the browser using its existing document readers. It ranks submitted applications using exact saved copies, existing links, filenames, role words, and stored job skills. Exact file evidence is labeled separately from content suggestions; similarity cannot verify a historical submission. Unreadable or image-only files can still be compared using saved records and filenames.

All job selections start unchecked. Search by role/company, select the applications you can confirm, then choose **Attach to selected applications** and confirm. This saves immediately. Other recorded resume versions are protected. New copies record the current confirmation/capture time rather than inventing a submission date, and travel with full JSON backups. Reopening or changing the selected file clears the previous review.

## Cover-letter workbench

### Application questions and writing detection

In the job form, open **Application writing** to choose Cover letter, Application questions, Both, No written response requested, or Not checked / unclear. Paste the employer's instructions and choose **Check wording**; when instructions are empty, this checks the job description. Smart Paste also shows a suggestion after applying listing details. Review the matched wording, then choose **Use suggestion & add detected questions**. Detection uses wording rules, handles explicit cover-letter negatives, and leaves conflicting or unclear instructions for manual review. Optional letters remain labeled in the matched wording.

Prompts and answers are saved separately from the cover-letter draft, with a word and character count per answer. Existing drafts are checked for letter wording or question prompts without being moved or replaced. Add missing questions manually and verify any limits in the original application. Save Job keeps the requirements and answers; they appear in job Details and full JSON backups. The Application helper has a separate Application answers readiness item. CSV remains a summary and does not include these question/answer records.

If text is already saved in the cover-letter field, edit the job and choose **Move this text as → An answer draft** or **A question / prompt**, then **Move to application questions**. Confirm to append the entire text as a new entry and clear the cover-letter field. Existing questions and answers are preserved. Review the entry and choose **Save Job** to keep the move; cancel the form to discard it.

In the job form’s **Application & dates → Cover letter**, choose a technical/evidence-led starter, a concise starter, or a saved profile template. Selecting a template changes its preview only. The technical starter prompts for project evidence, tools, design trade-offs, testing, and verifiable outcomes; replace square-bracket prompts with your own experience.

Use **Insert at cursor** to preserve the draft, or deliberately choose **Replace entire draft**. **Undo template** restores the prior draft until you manually edit or open another job. Switch between **Edit** and **Preview**, check the word count, and choose **Save Job** to persist the letter. Template fields use the company/role entered in this form and your saved profile name and links; values unavailable in the profile remain visible placeholders.

## Contract-to-hire conversion

Choose **Role details → Job Type → Contract-to-hire**, then open **Contract-to-hire conversion** in the job form. Keep the initial contract pay, pay period, and duration in the regular fields. Separately record the conversion status (potential, offered, converted, or not converting), job type after conversion, pay and pay period, expected or actual conversion date, and conditions or notes. All conversion fields are optional; unspecified terms remain unrecorded.

Choose **Save Job** to keep changes. Conversion details appear alongside the original terms in job Details and Compare Jobs, and are included in full JSON backups and the main CSV export/import. Marking a conversion as converted does not overwrite the original contract terms or change the application stage. The selected-job Cash Compass export continues to use the original advertised/offer pay; conversion terms remain in PipelineTrack.

## Cash Compass pay planning

Open **My Profile → Data Backup → Export to Cash Compass**, select up to 500 jobs, and download the pay-planning JSON. In [Cash Compass](../Cash-Compass/index.html#career), open **Career & Pay**, choose **Import jobs**, review the preview, and import. Review USD base pay and pay periods before comparing monthly estimates with living costs and deductions.

This selected-job export contains company, role, stage, and pay details; it excludes resumes, profiles, contacts, and notes. It is separate from a full workspace backup. Repeat imports update jobs by ID. Applications and offers remain potential income and never create paycheck transactions. See the [Cash Compass workflow](../Cash-Compass/README.md#pipelinetrack-connection) for assumptions and limits.

Use the export dialog's search to find companies, roles, locations, stages, or pay amounts. Start with no selected jobs; **Select search results** checks only matching rows. Selections persist across searches, with hidden selections counted in the status. **Clear all selections** deselects every job.

## 🚀 Getting Started

### Using PipelineTrack on a phone

Open the same PipelineTrack page on your phone. At screen widths of 700 px or less, the app switches to bottom navigation.

- **Today** shows your next moves and dashboard. **Agenda** opens Calendar & Activity in Agenda view on a phone, where you can review interviews and deadlines or switch calendar views.
- **Jobs** opens a searchable, sortable list with stage, work type, and seniority filters. Tap a job to open its full-screen details. Use the **Stage** picker to update your progress.
- Tap **+ Add Job**, then **⚡ Paste full listing** to fill in fields from a posting. Review the suggested values before choosing **Save Job**.
- **More → My Profile** is where you add skills and access **Data Backup**. Records are saved in the browser you use. To move a workspace between phone and desktop, export a full JSON backup on one device and import it on the other.

Choose **Explore sample workspace** to try eight fictional applications and a sample skills profile. You can also open `index.html?demo=1`. Demo changes stay in memory and never replace your saved workspace. Reload to reset the sample data; choose **Exit demo** to return to your records. Use the regular workspace for anything you want to keep.

Appearance controls and five named theme previews open in a separate **Settings** dialog (button or **S** shortcut; close with Escape, the close button, or an outside click), and **Your next moves** appears before dashboard statistics.

The dashboard includes an original pipeline illustration, tinted statistics cards, and accents for action and opportunity panels. These details follow the selected theme and contrast settings; the decorative illustration is hidden on phones and in print.

Settings are saved in this browser and include:

- **Sound feedback:** Optional quiet tones for success and error messages and manual theme changes, plus a distinct application-count milestone chime. Choose **Settings → Sound feedback → On** to enable them and hear a preview. Sound is off by default; your choice is saved in this browser. Rapid repeats and sounds in hidden tabs are suppressed. Tones are generated locally without audio downloads, and visual messages remain available when sound is off or unsupported.

- **Text size:** Small, Default, or Large; **Breathing room:** Compact, Comfortable, or Spacious.
- **Match your device:** Switch between light and dark as your device changes. Selecting a theme manually turns this off.
- **Higher contrast:** Stronger text, borders, and keyboard focus indicators, available with every theme.
- **Animation preference:** Follow device preferences or Reduce motion throughout the app, including animated counters. The separate theme animation toggle remains available.
- **Your starting page:** Open Dashboard, Job Board, or Calendar on the next load.
- **Date format:** Keep short month labels or use MM/DD/YYYY or DD/MM/YYYY for formatted job dates. This preference also determines ambiguous typed dates such as `03/04/2026` (Default uses month/day/year). Calendar headings, activity timestamps, and native date inputs retain their own formats.
- **Reset appearance:** Restore the dark theme, default text size, comfortable spacing, standard contrast, device motion preference, and default theme animation and color-blind settings. Records, starting page, and date format are preserved.

Job detail descriptions show section headings and spaced paragraphs and lists while retaining skill highlights. HTTP, HTTPS, and www addresses are clickable and open in a new tab; original saved description text stays unchanged. Company notes and the activity log use full-width reading panels.

1. Clone or download this folder and open `index.html` in any modern browser
2. Follow the **six-step getting started guide** that opens automatically — navigate steps with `←` / `→` arrow keys or the `‹ ›` buttons beside the dots, or reopen it anytime with the **?** button
3. Go to **My Profile** and add your skills, plus any certifications, degrees, licenses, diplomas, or bootcamps you have finished or are working toward
4. Go to **Job Board → + Add Job** — click **⚡ Paste full listing** to auto-fill fields from the raw posting, or fill in manually; paste the description in Job Info for an instant fit score
5. Click any job card to see your fit score and skill breakdown
6. Check **Learning Hub** to search recommendations and filter progress, and **Analytics** to explore activity, the pipeline ring, and matching jobs. Use **Review an email** on the Job Board to record correspondence after reviewing its suggested outcome
7. In **Goals**, set a weekly or monthly target, check days remaining and the suggested daily pace, and use the action button to add a job/contact or review your pipeline. History starts recording when you use the updated app; the activity heatmap shows jobs and contacts added over the last 28 days

Workspace records are saved in this browser’s localStorage, including reviewed email text and custom links. In **Settings**, choose Forest (dark), Daylight, Midnight, Sunset, or Ocean; labeled controls handle light/dark switching, theme transitions, and color-blind mode. The sidebar’s **Quick search** button or `Ctrl+Shift+K` / `Cmd+Shift+K` opens the command palette.

Core tracking runs in the browser without an account or application backend. CDN-hosted libraries/fonts, GitHub scanning, website lookups, and external courses or links require network access; a fresh offline load may not have those assets cached. Backups and exported files contain the data you choose to export. Demo changes remain temporary.

---

## 🛠️ Tech Stack

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![localStorage](https://img.shields.io/badge/Storage-localStorage-34d399?style=flat-square)
![PDF.js](https://img.shields.io/badge/PDF.js-v3.11.174-red?style=flat-square)
![Mammoth.js](https://img.shields.io/badge/Mammoth.js-v1.6.0-orange?style=flat-square)
![GitHub API](https://img.shields.io/badge/GitHub-REST%20API-181717?style=flat-square&logo=github&logoColor=white)
![Google Fonts](https://img.shields.io/badge/Font-Inter-4285F4?style=flat-square&logo=google&logoColor=white)

No frameworks, no build tools, no server. Open `index.html` in any modern browser and it works.

With Node.js 22 or later, run the full test suite from this folder:

```sh
node --test "tests/*.test.cjs"
```

Focused checks include `script-syntax.test.cjs` (page scripts and shared declarations), `application-email.test.cjs` (classification, duplicates, conflicting outcomes, and failed saves), `cover-letter.test.cjs` (preview, insertion, replacement, and undo), `profile-links.test.cjs` (URL validation, custom-link backups, and template fields), and `vault-helpers.test.cjs` (shared cards and uploads without duplicate drop listeners). Run an individual file with `node --test tests/<filename>`.

<details>
<summary>File structure</summary>

```text
PipelineTrack/
├── index.html
├── css/
│   ├── core/       # base variables, shared controls, global polish
│   ├── views/      # dashboard, board, calendar, profile, map, secondary views
│   ├── features/   # shared feature panels and career tools
│   └── ui/         # modals, sidebar, themes, motion, onboarding, workspace settings
├── javascript/
│   ├── core/       # app startup, state/storage, shared helpers, demo mode
│   ├── data/       # combined skills, learning, resources, and industry catalog
│   ├── views/      # dashboard, board, profile, resume, calendar, contacts, analytics, goals, map
│   ├── features/   # skills import, career tools, departments, job toolkit, extensions
│   └── ui/         # settings dialog, animations, themes, onboarding, accessibility
└── tests/          # Node.js checks; no package installation required
```

For changes to a screen, start with the matching JavaScript file in `javascript/views/` and its styles in `css/views/`. Shared data belongs in `javascript/data/catalog.js`; shared storage and helpers belong in `javascript/core/`. Feature extensions belong in `features/`, while settings, accessibility, and other shared interface behavior belong in `ui/`.

`index.html` loads local styles through `css/styles.css`, which imports the individual stylesheets in cascade order. Add new stylesheets there. The offline build follows these imports to cache and version every stylesheet. This simplifies the HTML; imported files still require separate browser requests.

The technology and industry catalogs are combined in `javascript/data/catalog.js`. Workspace layout, job toolkit, and appearance styles are combined in `css/ui/workspace.css`, with labeled sections. Other view and feature files remain separate so each area is easy to find.

Scripts remain classic browser scripts with shared globals. `index.html` defines their dependency order: demo setup first, settings and animation helpers, catalog and shared code, view renderers, then app startup and extensions. Styles retain their existing cascade order. Keep this order when adding files; no bundler or server is required.

</details>

---

## 📖 Full Feature Reference

<details>
<summary><strong>◈ Dashboard</strong></summary>

- **Stat cards** — Total Tracked (with `avg. X/wk · X/mo · X/yr` pace), Applied, In Progress, Offers, Not Selected, Avg Fit Score
- **Streak & nudge bar** — a warm animated streak card, seven-day activity strip, and newest-first job trail. Streaks count consecutive days with an opportunity added, not submissions alone. Open the card to explore jobs; animations respect reduced-motion settings. Pipeline Health separately flags Applied/Screening/Interview jobs with a recorded current stage lasting 14+ days.
- **Conversion Funnel** — Applied → Screening → Interview → Offer with counts and % conversion from each previous stage
- **Weekly Velocity** — animated 6-week bar chart showing jobs added per week
- **Upcoming Deadlines** — jobs with deadlines in the next 7 days, color-coded by urgency (yellow ≤2 days, red = today); overdue banner if any have passed; click to open the job
- **Time in Current Stage** — average days since the current stage was recorded, color-coded green/yellow/red. Existing jobs with unknown stage start dates are excluded; pipeline health uses the same recorded stage dates for its 14-day warning.
- **This Week summary** — jobs added, in-progress count, overdue follow-ups, and weekly goal progress
- **Top Skill Gaps** — click any tag to see jobs missing that skill
- **Top Skills** — matched skills show ✓ job count and are clickable
- **Pipeline Overview** — click any stage bar to see all jobs at that stage
- Recent applications list — click to open the full job detail

</details>

<details>
<summary><strong>📋 Job Board</strong></summary>

Nine stages: **Saved → Applied → Screening → Interview → Offer → Not Selected → Declined → Ghosted → Archived**

- **Not Selected** — company didn't pick you; date auto-stamped on the card and detail view
- **Declined** — you chose not to pursue; **Ghosted** — never heard back
- **Phone layout** — search, sort, and filter the job list. Open a job to change its stage or review details, requirements, and history.
- **Five layouts on wider screens:**
  - **Columns** — classic kanban with collapsible columns (state persists across refreshes); drag cards onto collapsed columns to move them — the column highlights with a dashed outline on hover to confirm the drop
  - **Action Queue** — Apply next, Follow up, Prepare for interviews, and Review offers; closest dates first until you save a custom order by dragging. Pinned jobs stay first. Drag between groups to update the stage, with Undo; entering Prepare sets Screening, and entering Completed & on hold sets Archived. Existing screening/interview stages are preserved when reordering within Prepare. Applications without a follow-up date use a seven-day reminder.
  - **Table** — sortable spreadsheet with sticky header, per-stage colored left-border accents, and color-coded stage dropdowns
  - **Timeline** — Gantt-style bars color-coded by stage with a stage legend and color dot per row label
  - **Map** — interactive map (OpenStreetMap + Nominatim, no API key) with color-coded pins per stage; jobs with multiple locations separated by `;` or `,` get a pin for each city; coords cached after first geocode so future loads are instant; click any pin to open the job detail
- Drag cards between columns · hover to reveal quick-delete **×** and **📍 pin** buttons · toggle inactive stages on/off
- **Pinned jobs** — pin any job to keep it at the top of every view; pinned cards show a blue accent border
- **Deadline urgency glow** — cards with imminent deadlines get a color-coded border (yellow ≤7d, orange ≤2d, red = today/overdue)
- **Sticky filter bar** — search and filter controls stay fixed at the top while you scroll
- **☐ Select (Bulk Actions)** — toggle select mode to pick multiple cards (or hit **Select All** to grab every visible card at once), then move stage, assign a Resume Vault resume, export a CSV, or delete in one shot; deletions include a 5-second undo toast
- **Action Queue selection** — in Select mode, click cards or use Enter/Space to toggle checkmarks. Dragging is disabled until you exit selection; Move to stage applies to the selected jobs.
- Filter by period · search by role/company/location · filter dropdowns for stage, work type (Remote / Hybrid / On-site / Remote–Hybrid / Hybrid–On-site / Flexible), seniority
- **⊜ Compare Jobs** — select 2–3 jobs to compare fit, salary, stage, skills, and benefits side by side

**Each job stores:** role, company, department, location, URL, job source, salary (auto-formatted), seniority, job type, work type, date posted, date applied, application deadline, stage, resume used (linked to Resume Vault), benefits (parsed into chips), company notes, job description, cover letter, personal notes.

**Salary parsing:** Enter shorthand such as `80–100k`, hourly ranges such as `$25.50–$32/hr`, or currency amounts such as `GBP 45–55k`. Shared k/m suffixes expand across ranges, cents are preserved, and qualifiers (`up to`, `starting at`) and compensation notes remain visible. A live preview shows the saved format. Explicit pay periods in the input are detected; the pay-period dropdown can override them. Periods estimated from bare amounts are marked for review. Smart Paste keeps pay frequency and recognizes salary lines without a currency symbol. Mixed currencies, reversed ranges, and malformed amounts remain as entered rather than being silently corrected.

The New Job and Edit Job forms group fields into Position & pay, Description & benefits, and Application & dates. Back/Next buttons guide entry; you can save from any tab. Only role and company are required. Posting links sit with position details, and company benefits lookup expands when needed.

Job date fields accept `YYYY-MM-DD`, `MM/DD/YYYY`, `DD/MM/YYYY`, month names such as `Nov 29, 2026` or `29 November 2026`, `today`, `yesterday`, and ages such as `28 days ago` or `2 weeks ago`. Deadlines also accept `in 7 days` or `in 2 weeks`. Calendar pickers and common-date buttons remain available. A preview shows the date before saving. Numeric dates with both numbers at most 12 follow **Settings → Date format** (Default uses month/day/year); the preview states the chosen order. Unambiguous numeric dates work in either order, and slash, dash, or dot separators are accepted. Four-digit years are required. Posting ages such as `30+ days` retain an approximate “on or before” date in editing, details, backups, and CSV export/import. Relative entries are resolved against the user's local calendar date when saved. Applied dates require a specific day; future posting/applied dates and invalid dates are rejected. Blank dates stay unknown.

- **Stage history** — open a job and choose **History**, or use **View history** beside the stage selector. The full-width timeline shows newest changes first, colored stage markers, time spent in each stage, and a current-stage summary. Hover a date for its exact timestamp. **Details** keeps a compact time-in-stage indicator; matched skills and skill gaps appear only on Details. Tab changes use a short fade and height transition that respects reduced-motion preferences. Stages are recorded automatically when adding jobs or changing stages through the board, table, bulk actions, action queue, or edit form. Unchanged saves and queue reordering do not add entries; undoing a queue move restores its previous history. Existing jobs and CSV imports receive a baseline labeled “start unknown,” with unknown durations rather than invented past dates. History is retained in JSON backups; CSV does not include it.
- **Benefits parsing** — recognizes common retirement spellings such as `401(k)`, bundled medical/dental/vision coverage, and paid holidays. Specific PTO and bonus matches suppress overlapping generic badges. Explicit exclusions are filtered out, and equity compensation is distinguished from common DEI/accounting wording. Parsing is rule-based; the original benefits text remains available through View all.
- **Benefits scanning** — Smart Paste and description edits extract listed benefits into an empty Benefits field, preserving the original wording. Under Job Info → Benefits & company notes, scan the description, read a linked company benefits page, or paste that page's text. Website access depends on the site's browser access policy; blocked pages require pasted text. Company page results retain their source and are labeled “Company-wide benefits — confirm for this role.” Missing benefits are shown as “Benefits not listed”; the app does not guess packages. Existing benefits are preserved, and all results remain editable.

**Add/Edit form tabs:** Details · Job Info · Application

- **Details:** position, location, pay, seniority, job type, and work type. Only role and company are required.
- **Job Info:** description for fit analysis, plus collapsible benefits and company notes.
- **Application:** posting link, job source, stage, dates, resume used, notes, and a collapsible cover letter. Optional sections open automatically when editing existing content; Save and Cancel stay visible while the form scrolls.

**Job source detection** — posting links automatically identify LinkedIn (including `lnkd.in`), ZipRecruiter, Indeed, Glassdoor, Monster, Dice, Wellfound, Handshake, and USAJOBS. Unrecognized or invalid links show **Other**; an empty link leaves the source blank. Detection uses the link's domain, without opening the posting or following redirects. Existing jobs with no source are filled on the next app load, and imported jobs are checked too. You can override the source (for example, **Referral**); manual values are preserved. Automatically detected values update when the link changes. Job source appears in job details and is included in JSON backups and the main CSV export/import.

**Previous application notice** — entering the same company and title as another tracked job shows its status, application date when available, and a **View entry** button. Matching ignores capitalization and extra spaces, and editing excludes the current job. The notice distinguishes saved roles from previous applications and still lets you save a new opening with the same title.

**⚡ Smart Paste / Job Posting Analyzer** — click "Paste full listing" at the top of the Details tab and drop in the raw job posting. The parser extracts role, company, location, salary, work type, job type, seniority, hybrid days, and duration; fills each field with a `✦ Auto-filled` tag so you know what was guessed; strips the metadata header from the description so the Job Info tab only shows the actual body of the listing. It also scores posting quality, estimates application effort, surfaces required/preferred skills, logistics, benefits, culture signals, red flags, and resume tailoring prompts. Saved jobs keep role profile, Job Fit, Posting Quality, and red-flag data for detail views and exports. Fields are editable — the tag disappears the moment you change a value. *(Parsing is best-effort — it catches the most common formats but may miss things depending on how the listing is structured. Always review the filled fields before saving.)*

**Milestone logging** — moving to Screening, Interview, or Offer opens a modal to log date, time, type, round, and notes. Milestones appear as a color-coded Application Timeline strip in the job detail; each is editable via ✎.

**Fit Analysis** (in job detail):
- Role-specific Skill Fit % based on profile skills vs. job description, with different weights for Software Engineering, Data / Analytics, IT / Support, Project / Product, and Customer / Banking roles (certifications also factor in)
- Job Fit % combines skill fit, posting quality, and red-flag penalties
- Posting Quality % and red-flag chips flag missing salary, vague work model, schedule pressure, unpaid/equity-only wording, hype-heavy language, and unrealistic entry-level requirements
- Matched skills (green) and gaps (red) highlighted directly in the description text
- **+** on any skill gap instantly adds it to your profile (as Beginner) and moves it to matched — fit score updates live
- **−** on any matched skill moves it back to gaps — useful for correcting false positives
- × dismiss button on any tag to remove it entirely — score updates instantly
- Linked contacts from Network appear inline
- Quick link to Cash Compass to check financial runway alongside an offer

</details>

<details>
<summary><strong>📅 Calendar & Activity</strong></summary>

- Toggle **Month / Week / Year / Agenda** layouts with prev/next navigation
- Five event categories: jobs, deadlines, interviews/screenings, contact follow-ups, and custom events. Filter by category; job-related card colors identify employment type, with department icons and text labels for context.
- **+ Add Event** — log job fairs with format, venue, meeting link, time, and notes; Join button appears on events with a link
- **Upcoming strip** — next 7 days of events at a glance
- **Agenda view** — every matching item in the selected month, grouped by date; switching between Month and Agenda preserves the month and event filter.
- **Compact cards** — company, role, status, and employment type; month cells show two cards and a **+ more** button for the full day. Employment-type colors and department icons follow the active theme.
- **Drag dates** — in Month or Week, drag cards to another day to update the displayed date: application date (or date added if no application date), deadline, screening, interview, contact follow-up, or custom event. Times and stages stay unchanged; Undo restores the previous date.
- **Day details** — click a day to see its items, available times, job status/type/work arrangement/location, and contact or event notes. Open jobs, edit contacts, join linked events, or add an event with the day prefilled; empty days work too.
- **Recent Jobs sidebar** — the five most recently added jobs beside Upcoming Agenda; click to open details. On narrow screens the sidebar stacks below the calendar.

</details>

<details>
<summary><strong>🤝 Network & Contacts</strong></summary>

- Add contacts with name, company, role, type, email, phone, LinkedIn, linked job, last contact date, next follow-up, and notes
- Stat strip showing totals, follow-ups due, and count by type
- Search, filter by type, sort by name/company/most recent
- Overdue follow-ups highlighted; dates appear in Calendar
- **Needs attention** — due and overdue follow-ups appear together above the contact cards.
- **Mark contacted** — records today's local date and clears a follow-up if it is due; future follow-ups remain. Use Edit to set the next reminder.
- Initial avatars, improved contact cards, keyboard focus, and separate empty states for an empty network and searches with no matches
- Linked contacts appear inside the job's detail modal

</details>

<details>
<summary><strong>🎯 Goals</strong></summary>

- Goal types: Applications Sent, Screenings, Interviews, Offers, Responses, Jobs Researched, Contacts Added
- Weekly or monthly period; live progress bar + status label (Complete / On Track / Behind / Not Started)
- Summary strip with mini progress rings · quick-add preset buttons
- **Calendar-based pace** — status compares progress with elapsed calendar days, rather than a fixed percentage; cards show how much is left, days remaining (including today), and the daily pace needed to finish. Weeks start on Sunday
- **Next actions** — add an application, research a saved job, add a contact, or review the pipeline directly from a goal card
- **Goal History** — completed periods show their last recorded progress and target. Recording starts with the updated app; earlier periods are not reconstructed. Up to 24 snapshots are retained per goal, with the 12 most recent completed entries shown for the selected goals
- **Activity heatmap** — 28 days of jobs and contacts added, with daily counts on hover; this measures additions, not stage changes
- Stage goals use recorded stage dates and count each job once per period for the selected stage, even after it moves on. Response goals count recorded screenings, interviews, offers, or not-selected outcomes. Unknown baseline stages are excluded, and later stages do not imply that an earlier stage occurred. Jobs Researched counts opportunities added during the period, regardless of current stage; Contacts Added uses the contact's date added. Goal history captures progress when data is saved or Goals is opened; scheduled milestone dates are separate from recorded stage dates.

</details>

<details>
<summary><strong>📊 Analytics</strong></summary>

- **Search snapshot** — active applications and strong skill matches for the selected date-added period.
- **Six metrics** — Submitted, Interviews, Offers, Progress rate, Average fit, and Not selected. Progress rate is the share currently in Screening, Interview, or Offer among jobs beyond Saved; it is not a historical response or conversion rate.
- **The lay of the land** — current stages in a pipeline ring, with clickable stage counts.
- **Building momentum** — opportunities added over 8 weeks or 12 months. Lines trace across and ring segments fill in sequence when motion is enabled; period buttons open matching jobs.
- **On your radar / Room to grow** — company and missing-skill rankings with job drill-downs.
- **A matter of fit / Opportunity mix** — ordered fit-score columns and work-type, job-type, and seniority bars with counts and percentages.
- **All time / This year / This month / This week** filter by the date opportunities were added. Stages show their current state. Reduced-motion preferences are respected.

</details>

<details>
<summary><strong>👤 My Profile</strong></summary>

- **Skills** — add individually or bulk-paste; search bar filters your skills in real time — if the skill isn't found a prompt lets you add it instantly or jump to the Learning Hub; level badges (Expert / Intermediate / Beginner) cycle on click; duplicates auto-skipped; casing auto-corrected on save and on load (e.g. `javascript` → `JavaScript`); Skill Coverage chart shows frequency across tracked jobs
- **Credential Tracker** — track certifications, degrees, diplomas, bootcamps, and licenses by status (Planned / In Progress / Completed), school or issuer, start date, target or completed date, progress %, and notes; descriptions still feed into fit scoring
- **Skill rows** — a two-column grid with room for long names and a three-segment indicator of your selected proficiency. Click the level button to cycle Beginner / Intermediate / Expert; remove controls support keyboard navigation. Rows stack into one column on smaller screens.
- **Bulk skill review** — paste comma-, semicolon-, or newline-separated skills, then choose Review skills. The modal cleans spacing/capitalization, offers optional spelling suggestions from the skill library, and skips duplicates. Edit or exclude entries before confirming; custom skills remain allowed and nothing is added until confirmation.
- **Email Templates** — Thank-You, Follow-Up, Withdrawal, and Custom messages. Preview them in the job cover-letter workbench before applying. Fields include `{{company}}`, `{{role}}`, `{{name}}`, `{{linkedin}}`, `{{github}}`, and `{{portfolio}}`; missing fields remain visible for completion.
- **Data Backup** — JSON export/import (merges by ID); CSV export/import (merges by role + company)
- **Your Links** — LinkedIn, GitHub, Portfolio, and labeled custom cards. Website validation accepts bare domains and normalizes them to HTTPS; Open/Copy are enabled for valid URLs, with a manual-copy fallback. Add, edit, or remove cards, then choose **Save links**. Custom links survive JSON backup/import.
- **Profile foundations** — shortcuts to skills, introduction, and links, with an indicator of which foundations have been added.

</details>

<details>
<summary><strong>📄 Resume Hub</strong></summary>

- **Library overview** — saved resume/cover-letter counts and shortcuts to scanning, writing polish, and each vault.
- **Cover Letter Vault** — store uploaded cover-letter files separately from the editable letter saved inside a job.
- **Resume Vault** — upload PDF, .docx, or .txt resumes; view in-browser, download, rename, or delete anytime; drag the ⠿ handle to reorder; persists across sessions and included in JSON backups
- **Resume Review** — click Review on any vaulted resume to get a scored analysis (0–100) across sections, writing quality, action verbs, quantifiable achievements, resume length, and skills gap vs. your tracked jobs; each finding has an "I'll fix it" button to track what you've addressed
- **Resume Parser** — PDF, .docx, plain text, or paste; detected skills importable in one click
- **GitHub / Portfolio Scanner** — scan public repos for languages and topics
- **Writing Polish** — flags passive voice, filler words, and weak language with a quality score
- **Resources & AI Tools** — curated links for writing, resume building, job research, and financial planning

</details>

<details>
<summary><strong>🧠 Learning Hub</strong></summary>

- Recommendations prioritize gaps in selected active jobs. Accepted offers and closed outcomes do not drive new learning recommendations.
- Search by skill, filter Not started / In progress / Completed, and show bookmarked resources only.
- Track learning progress in the plan. Completing a course does not automatically add a profile skill or credential; review your profile when ready.
- Sources: Coursera, Google, AWS, LinkedIn Learning, Udemy, and more
- Each resource shows estimated time commitment; bookmark picks and filter to saved only

</details>

<details>
<summary><strong>⌨ Keyboard Shortcuts & Command Palette</strong></summary>

| Key | Action |
|---|---|
| `Ctrl+Shift+K` | Open command palette |
| `N` | Open Add Job form |
| `E` | Open job picker — search by role, company, location, stage, seniority, job type, work type, or salary; click any result to edit |
| `/` | Focus the board search bar |
| `Escape` | Close any open modal |
| `1` / `2` / `3` | Switch tabs in Add / Edit Job modal |
| `D` / `H` | Switch to Details / History in an open job detail panel; inactive while typing or when another modal is open |
| `←` / `→`, `Home` / `End` | With a job detail tab focused, switch tabs or go to the first / last tab |
| `←` / `→` | Navigate onboarding steps (while guide is open) |

**Command palette** — search views, trigger actions, or jump to any job by name or company. Navigate with `↑ ↓`, confirm with `Enter`.

</details>

<details>
<summary><strong>🤖 Smart Auto-fill</strong></summary>

**Seniority** — inferred from title keywords (`Senior`, `Lead`, `Jr.`), level codes (`L3–L7`, `SDE I/II/III`), years-of-experience phrases, and responsibility language. Never overwrites a value you set manually.

**Department** — detected across 14 departments (Engineering, Data, Design, Product, Marketing, Sales, Finance, HR / People, Legal, IT Operations, Operations, Customer Success, Security, Research) from the job title and description.

**Work Type** — Remote / Hybrid / On-site / Remote–Hybrid / Hybrid–On-site / Flexible detected from the description. Hybrid wins if the word appears anywhere.

All three show an amber **✦ Auto-filled** badge so you always know the app set it, not you. Clearing any field manually removes the badge instantly.

</details>

<details>
<summary><strong>🎨 Other Features</strong></summary>

- **Job Card Hover Preview** — float preview with salary, stage, work type, deadline, and skill counts after ~0.5s hover
- **Department icons** — shared colored SVG badges across board cards/tables, dashboard job lists, calendar, job details, comparisons, map results, job pickers, and hover previews. Software roles get a code icon; Data and Security take precedence over broad Engineering inference. Manually entered departments are respected; unknown departments keep their label with a general icon. Accents adapt to theme and color-blind palette changes.
- **Fit Score Tooltip** — hover any fit badge to see matched count and gap count
- **Keyword Highlight** — matched skills highlighted green, gaps red, directly in the job description; × on any tag to dismiss false positives
- **Undo Deletion** — 5-second undo toast after deleting a job or skill; bulk deletions also undoable
- **Weekly Recap Modal** — appears automatically on Monday mornings with last week's application count, avg fit score, and pipeline progress
- **Back to Top** — ↑ button fades in when you scroll past 300px; click to smooth-scroll back
- **Skeleton flash** — views pulse once on switch to signal they're loading
- **Theme Change Animation** — theme switches get a soft accent sweep; use **✦** to turn it off/on, and `prefers-reduced-motion` is respected
- **Empty state illustrations** — inline SVG art for all empty states (no jobs, no results, no timeline entries, etc.)
- **Custom Select Dropdowns** — all dropdowns use a custom chevron arrow, hover border, and consistent font — no browser default styling
- **Linked Contacts** — contacts tied to a job appear inline in the job detail modal
- **Thank-You Tracking** — check "Thank-you sent" in milestone modals; ✓ shows in the Application Timeline
- **Getting Started Checklist** — progress bar on first use: add profile skills/credentials → add job → get fit score → visit Learning Hub
- **Color-Blind Mode** — ◑ toggle switches red/green to orange/blue
- **Print Summary** — `Cmd/Ctrl+P` or command palette prints a clean Analytics page

</details>

---

## Job preparation and decisions

- **Application checklist:** open job Details → Application checklist. Tick the starter tasks, add your own, or remove tasks that do not apply. Changes save immediately for that job and travel with full JSON backups.
- **STAR story bank:** open My Profile to save Situation, Task, Action, and Result examples with skill tags. Search by any story text or tag, edit existing stories, or jump here from a job's Interview preparation panel. Stories are included in full JSON backups.
- **Saved searches:** set your Job Board search, stage, work type, seniority, date period, sort, and archived visibility. Expand Saved job searches, name the selection, and choose Save current filters. Apply or delete it later. Saved searches are included in full JSON backups.
- **Application sources:** record or correct Job source when adding/editing a job (including Referral or Job fair). Analytics now groups tracked jobs, submitted applications, interviews, offers, and interview rates by source for the selected date-added period. Interview/offer history survives later outcomes; legacy records without history can undercount. An offer implies an interview; a saved/archived record alone is not treated as a submission.
- **Backup reminders:** My Profile → Data Backup shows the last full JSON export and saved changes since then. Dashboard reminders appear after seven days or ten saves that changed workspace data. CSV and selected-job exports do not reset this reminder. A download timestamp records the export request; keep the actual downloaded file somewhere safe.
- **Install and offline access:** open the hosted HTTPS site (or localhost) once while connected. My Profile shows offline setup status and an Install button when the browser supports it; phone browsers may offer Share → Add to Home Screen. After setup, core tracking reopens offline. Maps, external learning links, public-site scans, and PDF/Word extraction still require network access. Installing does not sync devices. Updates wait until all PipelineTrack tabs are closed so an open workspace keeps a consistent app version.

After changing any page script, stylesheet, manifest, or offline shell asset, run `node scripts/build-offline.cjs` before publishing. This validates local asset paths and regenerates the versioned offline asset list and app icons. The service worker caches only the explicit static shell, never workspace records or API responses.

- **Resume used:** in the job form’s Application & dates section, choose the exact file from Resume Hub and optionally add a version label. Save Job, then open Details to view or download the linked resume. Upload revisions as separate files. Deleting a vault file preserves its filename on the application, but removes file access. Full JSON backups preserve these links and version labels.
- **Interview preparation:** open a job's Details and expand Interview preparation. Add multiple rounds with interviewer names, dates, questions, and reflections; track the shared preparation checklist and choose Save preparation.
- **Original posting archive:** the first nonempty description saved after this update is captured with its source URL and capture timestamp. Later description edits preserve that copy. Existing jobs can also use Capture current posting; this records the current text, not a reconstructed historical listing. Download the copy as plain text.
- **Duplicate warnings:** the job form checks both company/title and matching posting URLs, ignoring common tracking parameters. Warnings allow you to keep separate openings.
- **Calendar export:** in job Details, expand Calendar export & follow-up. Save a follow-up date or download saved interview rounds, milestone dates, follow-ups, and offer response deadlines as `.ics`. Times use the receiving calendar's local time; dates without times create all-day events. Save preparation and offer edits before downloading.
- **Backup health:** My Profile shows the most recent JSON export requested from this browser. The dashboard prompts for a backup when none exists or the last export was over seven days ago. Keep downloaded files somewhere safe.
- **Offer decision worksheet:** record actual compensation, benefits, response deadline, personal priorities, negotiation, and decision notes in job Details. Saved details appear in the existing Compare Jobs view.

These job details are included in JSON backups; CSV remains a summary format and does not preserve the new worksheets or posting archive. Demo mode keeps changes temporary.

Run the persistence checks from the repository root with `node --test Personal_Projects/PipelineTrack/tests/job-save.test.cjs`.

## 🗺️ Roadmap Ideas

### Resume performance

Analytics → Resume performance compares submitted applications by saved resume contents, falling back to a recorded vault link or label when no copy exists. It follows the selected date-added period and shows application counts plus response, interview, and offer counts/rates. Select a count to review its jobs. Recorded stage history preserves outcomes after later stage changes; observed legacy history is excluded and older records may undercount. Responses include screenings, interviews, offers, and employer rejections. Unrecorded resumes appear in their own group. Samples below ten applications are labeled small; comparisons describe outcomes and do not establish that a resume caused them. No saved records are changed by this report.

- Support for additional industries beyond current coverage

## Focused workflow checks

Run from the repository root:

```sh
node --test Personal_Projects/PipelineTrack/tests/application-email.test.cjs
node --test Personal_Projects/PipelineTrack/tests/cover-letter.test.cjs
node --test Personal_Projects/PipelineTrack/tests/profile-links.test.cjs
node --test Personal_Projects/PipelineTrack/tests/vault-helpers.test.cjs
```

Posting extraction and skill matching have focused checks in `smart-paste.test.cjs` and `job-parsing.test.cjs`. Automated checks do not replace visual QA of responsive layouts.

---

## 📄 License

© 2026 Jordan. All Rights Reserved.

This project is publicly viewable for portfolio purposes only. You may not copy, use, modify, or distribute any part of this code without explicit written permission from the author.

To request permission, open an issue or reach out via GitHub.

---

*Built as part of a personal portfolio while actively searching for opportunities in tech.*
