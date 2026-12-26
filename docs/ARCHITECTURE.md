# Architecture

MaintainerOS is a local-first, dependency-free web app. There is no build
step, no server and no third-party CDN: open `index.html` from any static
host and it runs.

```mermaid
flowchart TD
    UI[index.html<br/>8 module views] --> APP[assets/js/app.js<br/>rendering + events]
    APP --> UTILS[assets/js/utils.js<br/>pure logic: scoring, similarity,<br/>labelling, changelog, load]
    APP --> STORE[assets/js/store.js<br/>state + localStorage + demo seed]
    APP --> CHARTS[assets/js/charts.js<br/>SVG bar / column charts]
    STORE --> LS[(localStorage)]
    TESTS[tests/utils.test.js<br/>node --test] --> UTILS
    CI[GitHub Actions CI] --> TESTS
```

## Design decisions

- **Pure core, thin shell.** All scoring/similarity/grouping logic lives in
  `utils.js` with zero DOM access, so it is unit-testable with Node's built-in
  test runner and reusable outside the browser.
- **No framework.** ES modules + template rendering keep the project readable
  for first-time contributors and fast on low-end devices.
- **Local-first privacy.** Repository data never leaves the browser. Import is
  paste/file JSON; export is a JSON download. No tokens are requested.
- **Transparent heuristics.** Every score formula is shown in the UI next to
  the score and documented in the README. Nothing is a black box.
- **Accessibility.** Skip link, labelled controls, focus-visible outlines,
  keyboard shortcuts (`/`, `n`, `1–8`), drag-and-drop always paired with
  button alternatives, `prefers-reduced-motion` support, print stylesheet.

## Module map

| File | Responsibility |
| --- | --- |
| `index.html` | All 8 module views, modals, semantic landmarks |
| `assets/css/styles.css` | Design system (dark ink + amber), responsive layout |
| `assets/css/print.css` | Paper-friendly output |
| `assets/js/app.js` | State wiring, rendering, events, import/export |
| `assets/js/utils.js` | Pure logic (tested) |
| `assets/js/store.js` | Persistence, demo seed, workspace import validation |
| `assets/js/charts.js` | Dependency-free SVG charts |
| `tests/utils.test.js` | 31 unit tests for the pure core |

## Data flow

1. On load, `store.js` reads localStorage (or seeds labelled demo data).
2. `app.js` renders every module from the single `state` object.
3. Any mutation updates `state`, persists it, and re-renders.
4. Import paths normalise external JSON through `utils.js` validators, so
   malformed data cannot corrupt the workspace shape.
