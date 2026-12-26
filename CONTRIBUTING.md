# Contributing to MaintainerOS

Thanks for helping maintainers everywhere. This project is intentionally
simple: no build step, no dependencies.

## Run locally
```bash
python3 -m http.server 8080   # or: npm run serve
# open http://localhost:8080
```
ES modules require serving over http(s) or a static host; opening the file
directly may block module imports in some browsers.

## Tests
```bash
npm test        # node --test tests/*.test.js
npm run check   # syntax-check all JS modules
```
New logic in `assets/js/utils.js` must come with tests in `tests/`.

## Guidelines
- Keep the pure-core rule: logic in `utils.js`, DOM in `app.js`.
- No runtime dependencies or CDN assets.
- UI changes must work with keyboard only and keep visible focus states.
- Scores must stay transparent: document any formula change in the README
  and `docs/DATA-MODEL.md`.
- Small PRs with a clear "why" get reviewed fastest.

## Reporting bugs / requesting features
Use the issue templates. For security issues, see `SECURITY.md`.
