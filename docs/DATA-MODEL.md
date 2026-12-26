# Data model

The whole workspace is one JSON object stored under the localStorage key
`maintainer-os-v1`, and exported/imported as a single file.

```jsonc
{
  "issues": [
    {
      "id": "string",
      "title": "string (required)",
      "body": "string",
      "author": "string",
      "labels": ["bug", "feature"],
      "severity": "low | medium | high | critical",
      "status": "triage | triaged | progress | done",
      "reactions": 0,
      "createdAt": "ISO 8601 date",
      "demo": false
    }
  ],
  "prs": [
    {
      "id": "string",
      "title": "string (required)",
      "author": "string",
      "status": "open | changes | approved | merged",
      "filesChanged": 0,
      "linesChanged": 0,
      "tests": "passed | failed | none",
      "labels": [],
      "checklist": [false, false, false, false, false, false],
      "createdAt": "ISO 8601 date",
      "demo": false
    }
  ],
  "rules": [
    { "id": "string", "keyword": "crash", "label": "bug", "demo": false }
  ],
  "release": {
    "version": "v1.2.0", "name": "", "date": "2026-12-26",
    "checklist": [false]
  },
  "settings": { "repo": "owner/repo", "maintainer": "", "capacity": 25 }
}
```

## Import formats

**Issues** — paste a JSON array; only `title` is required:
`[{"title":"Crash on save","body":"...","author":"ana","severity":"high","reactions":4,"createdAt":"2026-12-20"}]`

**Pull requests** — only `title` is required; `testsPassed: true/false` is
accepted as an alias for `tests`:
`[{"title":"Add cache","author":"ana","filesChanged":6,"linesChanged":240,"testsPassed":true}]`

Unknown fields are ignored; missing fields get safe defaults. Records with
`"demo": true` are sample data and can be deleted in one click without
touching real records.

## Scoring formulas (also shown in the UI)

- **Issue priority (0–100)** = severity (critical 40 / high 30 / medium 18 /
  low 8) + age in days (max 25) + reactions × 2 (max 20) + 15 if unlabelled.
- **Duplicate detection** = Jaccard similarity over title+body word sets
  (stopwords removed); pairs ≥ 0.45 are flagged.
- **PR risk (0–100)** = lines/20 (max 45) + files × 2.5 (max 25) +
  tests failing 30 / no tests 22 / passing 0.
- **Load heuristic (0–100)** = open-items vs stated capacity (max 55) +
  oldest-item age (max 25) + rising inflow (20). A signal, not a diagnosis.
