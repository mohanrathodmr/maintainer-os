# DESIGN.md — MaintainerOS

> A design system file for humans and AI agents, in the spirit of
> [getdesign.md](https://getdesign.md) and Refero Styles: drop this file
> into the project and every new screen should come out looking like
> MaintainerOS. Tokens below are the real values from
> `assets/css/styles.css` — if they drift, the CSS wins and this file
> must be updated in the same commit.

```yaml
name: MaintainerOS — Cinematic Amber
mood: black stage, warm amber light, calm command centre
theme: dark only
signature: the drag triage board, previewed live in the hero
```

## 1. Principles

1. **Calm over clever.** Maintainers are overloaded; the UI must feel
   like a quiet room. One accent colour, generous spacing, no noise.
2. **Show the maths.** Every score prints its formula where it is used.
   Design never hides logic behind decoration.
3. **One signature moment.** The hero previews the real drag board.
   Everything else supports it; nothing competes with it.
4. **Motion explains, never decorates twice.** One entrance, one hover
   response, one ambient loop per region — maximum.
5. **Works without the garnish.** No CDN, no JavaScript animation, or
   reduced-motion settings must still leave a complete, readable page.

## 2. Colour tokens

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#070706` | Page background (near-black, warm) |
| `--bg-2` | `#0c0c0a` | Recessed areas, board columns, footer |
| `--panel` | `#10100e` | Cards and panels |
| `--panel-2` | `#151410` | Raised cards inside panels |
| `--ink` | `#f4f1e8` | Primary text (warm off-white) |
| `--ink-2` | `#c9c4b4` | Secondary text |
| `--muted` | `#8f8a7a` | Labels, meta, placeholders |
| `--line` | `#23211b` | Hairline borders |
| `--line-2` | `#333026` | Stronger borders, inputs |
| `--amber` | `#f5a623` | The one accent: CTAs, scores, focus |
| `--amber-2` | `#ffbe45` | Accent hover / highlight text |
| `--amber-dim` | `rgba(245,166,35,.14)` | Tinted fills, icon chips |
| `--red` | `#ff5a47` | Danger, critical, high risk only |

Rules: amber is earned — primary action, live score, or focus state.
Never use red for decoration. Text on amber is `#181106`. No gradients
except amber light pools (spotlight, beam, shimmer) and photo-stage
duotones. Contrast: `--ink` on `--bg` ≈ 15:1, `--muted` on `--bg`
≈ 5.6:1 (labels only, never body copy).

## 3. Typography

| Role | Family | Notes |
| --- | --- | --- |
| Display | Space Grotesk 500–700 | Uppercase headlines, tight tracking |
| Body / UI | Inter 400–700 | 16px base, 1.6 line-height |
| Mono | JetBrains Mono 400/700 | Eyebrows, scores, meta, formulas |

Type scale (fluid, `clamp()`):

| Step | Size | Use |
| --- | --- | --- |
| Hero | `clamp(3.1rem, 7.6vw, 6.4rem)` / .94 | H1, uppercase, `-.035em` |
| Section | `clamp(2.2rem, 4.6vw, 3.6rem)` / 1.02 | H2, uppercase, `-.03em` |
| Card title | `1.22–1.35rem` | Panel and bento headings |
| Body | `1rem` / 1.6 | Paragraphs, max ~62ch |
| Small | `.88rem` | Hints, secondary copy |
| Eyebrow | `.72rem` mono, `.32em` tracking | Section labels, amber, with 34px rule |
| Meta | `.66–.74rem` mono, `.14–.2em` tracking | Tags, counts, folio lines |

Headline pattern: two or three short lines, last line amber or outlined
(`-webkit-text-stroke`), full stop included. Example: “Maintain /
without / **burning out.**”

## 4. Layout & shape

- Content width `1280px`, side padding `clamp(1.2rem, 4vw, 3rem)`.
- Section rhythm: `120px` top padding desktop, `84px` mobile.
- Radii: panels `22px`, showcase/bento `24–28px`, cards `16–20px`,
  inputs `13px`, buttons fully rounded (`999px`).
- Borders are 1px hairlines (`--line`); elevation comes from amber
  glow shadows on primary elements only, e.g.
  `0 12px 34px rgba(245,166,35,.28)`.
- Console layout: 272px sticky sidebar + fluid main; collapses to a
  horizontal module rail under `880px`. Breakpoints: `1080 / 880 / 560`.
- Film grain overlay at 5% opacity, `pointer-events:none`, above all.

## 5. Components (original implementations)

Landing patterns inspired by Aceternity UI, Magic UI, React Bits and
Motion Primitives, **recreated from scratch in vanilla CSS/JS** — no
component code copied (see §8 for licences).

| Pattern | Where | Behaviour |
| --- | --- | --- |
| Spotlight hero | `.hero::before` | Amber light pool follows cursor (`--mx/--my`) |
| Animated text | `.word-rotator`, `.shimmer` | Eyebrow word cycles maintainer jobs; gradient shimmer on one heading line |
| Bento showcase | `.bento-grid` | 4-col grid, two wide cells, spotlight hover, icon chips |
| Border beam | `.beam::after` | One travelling conic highlight; static edge fallback |
| Marquee | `.marquee` | Outlined display words, 30s linear loop |
| Magnetic buttons | `.magnetic` | Primary CTAs lean toward the cursor |
| Floating chips | `.float-chip` | Slow 6s bob over the hero stage |
| Scroll progress | `.scroll-progress` | 2px amber bar, position only |
| Count-up stats | `.hero-proof`, `.numbers` | Numbers count once, formatting preserved |

Icons are original inline SVGs (1.7px stroke, round caps, amber on
`--amber-dim` chip) drawn for this project — the same slot where
unDraw / Open Peeps / 3dicons art would go, kept monochrome so the
black-and-amber stage stays intact.

## 6. Motion rules

Engine: **Anime.js 3.2.2** (MIT) from CDN with SRI, loaded as an
optional enhancement in `assets/js/motion.js`. The app logic in
`app.js` never depends on it.

- Easing: `cubicBezier(.22,1,.36,1)` for entrances; springs
  `spring(1, 90–120, 11–13, 0)` for hovers and chips. No bounce on
  anything that carries data.
- Durations: entrances 850–1150ms, stagger 85–90ms, hovers ~450ms,
  word rotator 2.6s cycle. Ambient loops (marquee, beam, float) are
  slow (≥6s) and low-contrast.
- Animate `transform` and `opacity` only. Never animate layout.
- Initial hidden states are set **by JS after Anime.js loads**, never
  in CSS — so a blocked CDN can never hide content.
- `prefers-reduced-motion: reduce`: all entrances, loops, spotlight,
  shimmer, beam and smooth scrolling off; final state immediately.
  Scroll progress stays (position information, not motion).
- Pointer effects are `pointer:fine` only. Touch gets the static,
  fully usable layout.
- One entrance per element. Re-rendering a module must not replay
  landing animations.

## 7. Voice in the UI

Plain, honest, maintainer-to-maintainer. Say the limit out loud
(“No live GitHub sync”, “a heuristic, not a diagnosis”). Numbers are
real (modules, tests) or clearly labelled demo data. No fake users,
stars, testimonials or urgency.

## 8. Third-party design resources & licences

Checked 26 Dec 2026 against each project's site/repository:

| Resource | Licence | How it is used here |
| --- | --- | --- |
| [Anime.js](https://animejs.com) | MIT | Loaded from CDN (SRI-pinned) for the motion layer |
| [Magic UI](https://magicui.design) | MIT (free set) | Pattern inspiration only; no code copied |
| [Motion Primitives](https://motion-primitives.com) | MIT | Pattern inspiration only; no code copied |
| [React Bits](https://reactbits.dev) | MIT + Commons Clause | Inspiration only — clause forbids redistributing components, so nothing is copied |
| [Aceternity UI](https://ui.aceternity.com) | Own licence, paid tiers | Inspiration only; no free or paid code copied |
| [Open Peeps](https://openpeeps.com) | CC0 | Not used; original SVG icons instead |
| [3dicons](https://3dicons.co) | CC0 (free set) | Not used; original SVG icons instead |
| [unDraw](https://undraw.co) | Own licence, no attribution needed | Not used; original SVG icons instead |
| getdesign.md / Refero Styles | — | Format inspiration for this file |
| Mobbin / Httpster / Land-book | — | Landing-quality reference only |

Fonts: Space Grotesk, Inter, JetBrains Mono via Google Fonts (OFL).

## 9. Do / Don't

- ✅ Add a module → reuse panel, stat and eyebrow patterns; give it a
  number (`09`) and a mono tag.
- ✅ New landing section → one headline pattern, one motion idea.
- ❌ No second accent colour, no purple/blue gradients, no glassmorphism
  beyond the hero mini-board and nav blur already present.
- ❌ No copied component code from any library above, paid or free.
- ❌ No animation that delays reading the console; the app is the product.
