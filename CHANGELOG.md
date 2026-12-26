# Changelog

All notable changes to MaintainerOS are documented here.
Format follows Keep a Changelog; versions follow Semantic Versioning.

## [1.1.0] - 2026-12-26
### Added
- DESIGN.md design system: colour/type tokens, layout rules, motion
  rules, component patterns, do/don't list and third-party licences.
- Anime.js 3.2.2 (MIT, CDN + SRI) motion layer (`assets/js/motion.js`):
  staggered hero entrance, count-up proof stats, animated eyebrow text,
  staggered bento/numbers reveals and spring hovers. Optional
  enhancement only — blocked CDN or `prefers-reduced-motion` leaves the
  page complete and static.
- Landing polish: cursor spotlight hero, border-beam highlight, bento
  showcase grid with original SVG icons, shimmer headline, scroll
  progress bar and nav shadow on scroll. Patterns inspired by
  Aceternity UI / Magic UI / React Bits / Motion Primitives, recreated
  as original code; no third-party component code or illustration
  assets copied (see DESIGN.md §8).

## [1.0.0] - 2026-12-26
### Added
- Dashboard with workload stats, status chart, attention list, weekly inflow.
- Issue Triage board: JSON import, manual add/edit, auto-label suggestions,
  keyword automation rules, priority scoring, Jaccard duplicate detection,
  drag-and-drop + keyboard-friendly column moves, search/filter/sort.
- PR Review Queue: JSON import, risk scoring, per-PR review checklist,
  status workflow.
- Release Checklist Generator: grouped changelog (Features/Fixes/Docs/Other)
  from merged PRs and completed issues, Markdown export/download.
- Contributors leaderboard derived from imported activity.
- Maintainer Load analytics: weekly inflow, age buckets, response load and
  a transparent overload heuristic with honest framing.
- Automation Rules CRUD with a live rule tester and apply-to-all.
- Settings: repository info, capacity, workspace export/import, labelled
  demo data, reset.
- PWA manifest, print stylesheet, keyboard shortcuts, debounced search.
- 31 unit tests (`node --test`) and GitHub Actions CI.
