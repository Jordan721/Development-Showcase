# Development Showcase

<div align="center">

[![Live Demo](https://img.shields.io/badge/Live-Demo-a855f7?style=for-the-badge)](https://jordan721.github.io/Development-Showcase/)
[![Portfolio](https://img.shields.io/badge/My-Portfolio-7c3aed?style=for-the-badge)](https://jordan721.github.io/Jordan_Alexis/)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Connect-0077B5?style=for-the-badge&logo=linkedin)](https://www.linkedin.com/in/jordan-alexis/)

**A collection of projects I've built over the years — from academic coursework to personal experiments — all in one place to showcase what I can do.**

</div>

---

## Three ways to explore

[Open the showcase](https://jordan721.github.io/Development-Showcase/) and use **Switch experience** below the navigation bar to browse 25 projects and collections across five categories.

| View | How to explore |
| --- | --- |
| **Explore** | Follow a floating portal, try a featured demo, or search the full directory. The portals respond to mouse movement, project cards appear as you scroll, and each category has its own animated symbol. |
| **Desktop** | Open a JordanOS folder to see its projects. The folder bounces open and screenshot tiles appear in sequence. Select a tile to launch the project. |
| **Universe** | Choose one of five planets in a rotating spiral galaxy. A spacecraft flies to your selection and the project panel shows the destinations for that planet. |

Explore opens by default. Desktop and Universe share the selected category and always show its full collection. Return to Explore to pick up where you left off with your search and filters.

## Finding a project

- **Start Here** features [PipelineTrack](case-studies/pipelinetrack.html), [Algorithm Arena](case-studies/algorithm-arena.html), and [AnimateLab](case-studies/animatelab.html). Each includes a demo challenge, a case study, and links to the live project and source.
- **Recently Updated** shows three changes from Git history with links to the commits.
- **Search and filters** work together. Search by name, description, platform, technology, or skill, then narrow the results by skill and technology. Counts update as you filter. Choose **Clear all filters** or **Show everything** to reset.
- **Surprise Me** spins a cancelable roulette of matching project names, then scrolls to the winning card and gives it keyboard focus. A single match opens in the directory immediately. With no matches, the filters reset before the draw.
- **Project cards** include screenshots, platform labels, and technology badges. Animated totals above the directory show projects and collections, technologies, worlds, and games in the Vault.

## Motion and accessibility

Use **Pause motion** in the footer to stop decorative animation and skip the roulette spin. The homepage starts with motion paused if your device requests reduced motion. The galaxy stops rendering when it leaves the viewport or the browser tab is hidden.

Keyboard users can skip to the directory, switch views, select folders or planets, and press Esc to cancel roulette. The directory announces result counts as filters change.

---

## Project Sections

### Personal Projects

**Experiment lab · 9 projects** — Independent projects and personal work:

| Project | Tech | Platform |
|---------|------|----------|
| Cash Compass | HTML, CSS, JS, Chart.js | Desktop, Mobile |
| Console Chronicles | SQL.js, Chart.js, JS | Desktop |
| Bagel Byte Academy | HTML, CSS, JS, Three.js | Desktop |
| Bagely Bytes Programming | HTML, CSS, JS | Desktop, Mobile |
| ThreatAware | HTML, CSS, JS | Desktop, Mobile |
| Algorithm Arena | HTML, CSS, JS, Chart.js | Desktop, Mobile |
| AnimateLab | HTML, CSS, JS, Canvas, SVG | Desktop, Mobile |
| Endpoint Explorer | HTML, CSS, JS, Fetch API | Desktop |
| PipelineTrack | HTML, CSS, JS, localStorage | Desktop |

### Professional Projects

**Workbench · 5 projects** — Internships, bootcamps, and professional experience:

| Project | Tech | Platform |
|---------|------|----------|
| Dark Mode Showcase | HTML, CSS, JS | Desktop, Mobile |
| One Heck Of A Sandwich | HTML, CSS, JS | Desktop, Mobile |
| The Midnight Archive | HTML, CSS, JS | Desktop, Mobile |
| Data Pipeline Engine | HTML, CSS, JS | Desktop |
| Year Up United Bootcamp | Full Stack, Java, Spring Boot | Desktop |

### Academic Projects

**Launchpad · 6 projects** — Coursework and class assignments:

| Project | Tech | Platform |
|---------|------|----------|
| Run Like A G.U.R.L | HTML, CSS, JS | Desktop, Mobile |
| Social Com's Final | HTML, CSS, JS | Desktop, Mobile |
| Orbit Control | p5.js, Arduino, JS | Desktop |
| Dimensional Playground | A-Frame, WebVR, Three.js, Web Audio | Desktop, Mobile |
| The One Day Triathlon | HTML, CSS, JS, Responsive Design | Desktop, Mobile |
| Prospect Park Project | Wix, Web Design | Desktop, Mobile |

### Game Vault

**Arcade · 1 collection** — Games, mockups, and interactive ideas remade for the web:

| Project | Tech | Platform |
|---------|------|----------|
| Game Vault (hub) | HTML, CSS, JS, Canvas | Desktop |

### Art & Design

**Creative studio · 4 projects** — Digital art, design projects, and creative work:

| Project | Tech | Platform |
|---------|------|----------|
| Art & Design Portfolio | HTML, CSS, JS, Graphic Design | Desktop, Mobile |
| Art History Montage | HTML, CSS, JS | Desktop, Mobile |
| Human Rights Poster | HTML, CSS, JS | Desktop, Mobile |
| Watt's Gaming Brand Guide | HTML, CSS, JS, InDesign | Desktop, Mobile |

---

## Built With

```
HTML5        — Structure & semantics
CSS3         — Responsive layouts, shapes, animations, CSS variables
JavaScript   — View switching, filters, Web Animations API, IntersectionObserver
Canvas 2D    — Spiral galaxy, twinkling stars, and spacecraft
Google Fonts — DM Sans & Space Grotesk
```

No frameworks or build tools — vanilla web technologies only.

---

## Quick Start

```bash
git clone https://github.com/Jordan721/Development-Showcase.git
cd Development-Showcase

# Open index.html directly, or use a local server:
npx serve
# or
python -m http.server 8000
```

---

## Project Structure

```
Development-Showcase/
├── index.html                 # Creative playground homepage
├── assets/
│   ├── css/                   # Shared styles and view-specific animations
│   ├── js/                    # Homepage behavior by feature
│   ├── legacy/                # Previous homepage CSS and JS (unused)
│   └── showcase/              # Project screenshots
├── case-studies/              # Featured project walkthroughs
├── scripts/                   # Preview generation and browser checks
├── favicon.svg                # Site icon (JA initials)
├── Academic_Projects/
│   ├── RunLikeAG.U.R.L/
│   ├── Social_Com's_Final/
│   ├── Orbit_Control/
│   ├── Dimensional_Playground/
│   └── One_Day_Triathlon_Website/
├── Professional_Projects/
│   ├── DarkModes/
│   ├── One_Heck_Of_A_Sandwich_Web_Edition/
│   ├── Neighborhood-Library/
│   └── Data_Pipeline/
├── Personal_Projects/
│   ├── Cash-Compass/
│   ├── Console_Chronicles/
│   ├── Bagel_Byte_Academy/
│   ├── Bagely_Bytes_Programming/
│   ├── Threat_Aware/
│   ├── Algorithm_Arena/
│   ├── AnimateLab/
│   ├── Endpoint_Explorer/
│   └── PipelineTrack/
├── Game_Vault/
│   ├── index.html
│   ├── Beat_Burst/
│   ├── Idea_Space/
│   ├── RuinMaker/
│   ├── The_Unfair_Game_Web_Ed/
│   ├── THW/
│   └── TypeboundDungeon/
├── Art/
│   ├── index.html
│   ├── art-history.html
│   ├── art-history.css
│   ├── human-rights.html
│   ├── human-rights.css
│   ├── brand-guide.html
│   ├── brand-guide.css
│   └── Pics/
└── README.md
```

The Prospect Park project and Year Up United Bootcamp collection link to external sites; they are not local project folders.

### Maintaining the homepage

All three views read the same project cards in [index.html](index.html). To add a project, copy a `.project-card` link into the appropriate chapter's `.card-grid`. Update the destination, screenshot and alt text, heading, description, platform labels, and technology tags. Separate multiple skills in `data-skills` with `|`.

The project, technology, and world totals come from the directory. Game Vault counts as one collection. Its six games are counted separately in the hero, so edit the **Vault games** number in `index.html` when that collection changes. When adding a directory card, update the static counts in the HTML, this README, and the expected counts in `scripts/check-showcase.cjs`.

| Feature | Files |
| --- | --- |
| Shared homepage and case study styles | [showcase.css](assets/css/showcase.css) imports the section styles, motion rules, and responsive layouts |
| Explore portals, counters, and scroll effects | [explore.css](assets/css/explore.css) and [explore.js](assets/js/explore.js) |
| Search, filters, and roulette | [filters.js](assets/js/filters.js) and [discovery.js](assets/js/discovery.js) |
| View switching and Desktop folders | [experiences.js](assets/js/experiences.js) and [experiences.css](assets/css/experiences.css) |
| Universe planets and canvas rendering | [universe.css](assets/css/universe.css) and [galaxy.js](assets/js/galaxy.js) |
| Motion preferences | [motion.js](assets/js/motion.js) and [motion.css](assets/css/motion.css) |

### Refreshing previews and recent updates

Run `node scripts/refresh-showcase.cjs` after committing project changes to refresh the recent updates section. It reads the latest commit for each local project and writes static HTML, so visitors do not need GitHub API access or JavaScript to see the updates. External destinations are excluded from local update history.

Screenshots live in `assets/showcase/`. To capture missing images, run `node scripts/refresh-showcase.cjs --capture --browser="C:/Program Files/Google/Chrome/Application/chrome.exe"` (adjust the browser path for your system). Existing images are preserved; remove an individual screenshot before running the command to recapture that project. The capture command serves local demos temporarily on the loopback interface and visits the two external destinations for their previews.

For browser smoke checks, run `node scripts/check-showcase.cjs "C:/Program Files/Google/Chrome/Application/chrome.exe"` with Node 22 or newer. It checks the preview count, recent updates, search, technology filtering, empty results, reset, and desktop/mobile layout, and saves verification screenshots to a temporary directory.

---

## Connect

- **Portfolio**: [jordan721.github.io/Jordan_Alexis](https://jordan721.github.io/Jordan_Alexis/)
- **LinkedIn**: [linkedin.com/in/jordan-alexis](https://www.linkedin.com/in/jordan-alexis/)
- **Linktree**: [linktr.ee/Jordan_Alexis_](https://linktr.ee/Jordan_Alexis_)
- **GitHub**: [github.com/Jordan721](https://github.com/Jordan721)

---

<div align="center">

**Made by Jordan Alexis**

[![Star This Repo](https://img.shields.io/github/stars/Jordan721/Development-Showcase?style=social)](https://github.com/Jordan721/Development-Showcase)

</div>
