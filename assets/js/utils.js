/**
 * MaintainerOS — pure core logic.
 * No DOM, no storage: every function here is unit-tested in tests/.
 * The same model is mirrored by cli/maintaineros_cli.py (Python) and
 * expressed relationally in sql/schema.sql.
 *
 * @typedef {Object} Issue
 * @property {string} id
 * @property {string} title
 * @property {string} [body]
 * @property {string} [author]
 * @property {"low"|"medium"|"high"|"critical"} [severity]
 * @property {"triage"|"triaged"|"progress"|"done"} status
 * @property {string[]} labels
 * @property {number} [reactions]
 * @property {string} createdAt  ISO date string
 * @property {boolean} [demo]
 *
 * @typedef {Object} PullRequest
 * @property {string} id
 * @property {string} title
 * @property {string} [author]
 * @property {"open"|"changes"|"approved"|"merged"} status
 * @property {number} filesChanged
 * @property {number} linesChanged
 * @property {"passed"|"failed"|"none"} tests
 * @property {string} createdAt  ISO date string
 * @property {boolean} [demo]
 *
 * @typedef {Object} Rule
 * @property {string} id
 * @property {string} keyword  case-insensitive substring of title + body
 * @property {string} label    label added when the keyword matches
 *
 * @typedef {Object} ScoreFactor
 * @property {string} key
 * @property {string} label
 * @property {number} points
 * @property {number} max
 * @property {string} note
 *
 * @typedef {Object} ExplainedScore
 * @property {number} score            0-100
 * @property {ScoreFactor[]} factors   points always sum to the score
 */

export const ISSUE_STATUSES = [
  { id: "triage", label: "Needs triage" },
  { id: "triaged", label: "Triaged" },
  { id: "progress", label: "In progress" },
  { id: "done", label: "Done" },
];

export const PR_STATUSES = ["open", "changes", "approved", "merged"];

export const REVIEW_CHECKLIST = [
  "Read the linked issue / motivation",
  "CI is green (or failure is understood)",
  "Tests cover the new behaviour",
  "No unrelated changes in the diff",
  "Docs / changelog updated if user-facing",
  "Breaking changes called out explicitly",
];

export const RELEASE_CHECKLIST = [
  "All target PRs merged and CI green on main",
  "Version bumped (package / manifest / tags)",
  "Changelog reviewed and grouped",
  "Migration / breaking-change notes written",
  "Smoke test on a clean install",
  "Git tag created and pushed",
  "GitHub release published with notes",
  "Announce to users (discussion / social / blog)",
  "Close or relabel shipped issues",
  "Thank contributors by name",
];

const LABEL_KEYWORDS = {
  bug: ["bug", "crash", "error", "broken", "fails", "failing", "exception", "regression", "not working", "freeze", "blank screen"],
  feature: ["feature", "request", "add support", "enhancement", "would be nice", "proposal", "new option", "allow"],
  docs: ["docs", "documentation", "readme", "typo", "example", "guide", "tutorial", "comment in code"],
  question: ["how do i", "how to", "question", "help", "why does", "is it possible", "confused", "?"],
  performance: ["slow", "performance", "memory leak", "lag", "timeout", "cpu"],
  security: ["security", "vulnerability", "xss", "injection", "token leak", "cve"],
};

/**
 * Suggest labels from issue text using keyword matching.
 * @param {string} [title]
 * @param {string} [body]
 * @returns {string[]} label names, in LABEL_KEYWORDS order
 */
export function suggestLabels(title = "", body = "") {
  const text = `${title} ${body}`.toLowerCase();
  const found = [];
  for (const [label, keywords] of Object.entries(LABEL_KEYWORDS)) {
    if (keywords.some((k) => text.includes(k))) found.push(label);
  }
  return found;
}

/** Apply maintainer keyword→label rules. Returns labels added by rules. */
export function applyRules(title = "", body = "", rules = []) {
  const text = `${title} ${body}`.toLowerCase();
  const added = [];
  for (const rule of rules) {
    if (!rule.keyword || !rule.label) continue;
    if (text.includes(String(rule.keyword).toLowerCase()) && !added.includes(rule.label)) {
      added.push(rule.label);
    }
  }
  return added;
}

/** Merge label lists, de-duplicated, order-preserving, trimmed/lowercased. */
export function mergeLabels(...lists) {
  const out = [];
  for (const list of lists) {
    for (const raw of list || []) {
      const label = String(raw).trim().toLowerCase();
      if (label && !out.includes(label)) out.push(label);
    }
  }
  return out;
}

const SEVERITY_POINTS = { critical: 40, high: 30, medium: 18, low: 8 };

/**
 * Issue priority score, 0–100.
 * severity ≤40 + age ≤25 (1 pt/day) + reactions ≤20 (2 pts each)
 * + 15 if the issue has no labels yet (needs triage attention).
 */
/**
 * Explainable priority model (see docs/METHOD.md).
 * Returns the score AND the per-factor breakdown shown in the UI,
 * so a maintainer can always answer "why is this issue ranked here?"
 */
/**
 * @param {Issue} issue
 * @param {number} [now] epoch milliseconds, injectable for tests
 * @returns {ExplainedScore}
 */
export function explainPriority(issue, now = Date.now()) {
  const severityKey = SEVERITY_POINTS[issue.severity] ? issue.severity : "medium";
  const ageDays = Math.max(0, Math.floor((now - new Date(issue.createdAt).getTime()) / 86400000) || 0);
  const reactionCount = Math.max(0, Number(issue.reactions) || 0);
  const unlabelled = !issue.labels || issue.labels.length === 0;
  const factors = [
    {
      key: "severity", label: `Severity: ${severityKey}`,
      points: SEVERITY_POINTS[severityKey], max: 40,
      note: "How much harm waiting causes users.",
    },
    {
      key: "age", label: `Waiting ${ageDays} day${ageDays === 1 ? "" : "s"}`,
      points: Math.min(25, ageDays), max: 25,
      note: "1 point per day, capped at 25 so old trivia cannot outrank fresh breakage.",
    },
    {
      key: "reactions", label: `${reactionCount} reaction${reactionCount === 1 ? "" : "s"} from users`,
      points: Math.min(20, reactionCount * 2), max: 20,
      note: "2 points per reaction, capped at 20 — demand matters, brigading does not win.",
    },
    {
      key: "triage", label: unlabelled ? "Not triaged yet (no labels)" : "Already labelled",
      points: unlabelled ? 15 : 0, max: 15,
      note: "Unlabelled issues get attention first so nothing sits unseen.",
    },
  ];
  const score = Math.min(100, factors.reduce((sum, f) => sum + f.points, 0));
  return { score, factors };
}

export function priorityScore(issue, now = Date.now()) {
  return explainPriority(issue, now).score;
}

export function priorityBand(score) {
  if (score >= 70) return "high";
  if (score >= 40) return "med";
  return "low";
}

/** Tokenise text into a word set for similarity (stopwords removed). */
const STOPWORDS = new Set(["the", "a", "an", "is", "it", "to", "of", "in", "on", "when", "and", "or", "for", "with", "this", "that", "i", "my", "me", "not", "does"]);
export function tokenize(text = "") {
  return new Set(
    String(text).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
      .filter((w) => w.length > 2 && !STOPWORDS.has(w)),
  );
}

/** Jaccard similarity of two texts, 0–1. */
export function jaccardSimilarity(a, b) {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const word of setA) if (setB.has(word)) intersection += 1;
  return intersection / (setA.size + setB.size - intersection);
}

/**
 * Find likely duplicate pairs among open issues.
 * Returns [{aId, bId, similarity}] sorted by similarity desc.
 */
export function findDuplicates(issues, threshold = 0.45) {
  const open = issues.filter((i) => i.status !== "done");
  const pairs = [];
  for (let i = 0; i < open.length; i += 1) {
    for (let j = i + 1; j < open.length; j += 1) {
      const sim = jaccardSimilarity(
        `${open[i].title} ${open[i].body || ""}`,
        `${open[j].title} ${open[j].body || ""}`,
      );
      if (sim >= threshold) pairs.push({ aId: open[i].id, bId: open[j].id, similarity: sim });
    }
  }
  return pairs.sort((x, y) => y.similarity - x.similarity);
}

/**
 * PR review risk score, 0–100.
 * size ≤45 (lines/20) + files ≤25 (2.5/file) + tests: failing 30, none 22, passing 0.
 */
/**
 * Explainable PR risk model — same breakdown pattern as explainPriority.
 * @param {PullRequest} pr
 * @returns {ExplainedScore}
 */
export function explainRisk(pr) {
  const lines = Math.max(0, Number(pr.linesChanged) || 0);
  const files = Math.max(0, Number(pr.filesChanged) || 0);
  const factors = [
    {
      key: "size", label: `${lines} lines changed`,
      points: Math.min(45, Math.round(lines / 20)), max: 45,
      note: "Bigger diffs hide more defects per review minute.",
    },
    {
      key: "spread", label: `${files} files touched`,
      points: Math.min(25, Math.round(files * 2.5)), max: 25,
      note: "Wide changes cross module boundaries and break assumptions.",
    },
    {
      key: "tests",
      label: pr.tests === "failed" ? "Tests failing" : pr.tests === "none" ? "No tests" : "Tests passing",
      points: pr.tests === "failed" ? 30 : pr.tests === "none" ? 22 : 0, max: 30,
      note: "Failing tests are a stop sign; missing tests mean the reviewer is the test suite.",
    },
  ];
  const score = Math.min(100, factors.reduce((sum, f) => sum + f.points, 0));
  return { score, factors };
}

export function prRiskScore(pr) {
  return explainRisk(pr).score;
}

/** Group merged PRs + done issues into changelog sections by label/title keywords. */
export function groupChangelog(prs = [], issues = []) {
  const groups = { Features: [], Fixes: [], Docs: [], Other: [] };
  const classify = (title, labels = []) => {
    const text = `${title} ${labels.join(" ")}`.toLowerCase();
    if (/\b(fix|bug|crash|regression|hotfix)\b/.test(text)) return "Fixes";
    if (/\b(docs|readme|guide|typo|documentation)\b/.test(text)) return "Docs";
    if (/\b(feat|feature|add|new|support|introduce)\b/.test(text)) return "Features";
    return "Other";
  };
  for (const pr of prs.filter((p) => p.status === "merged")) {
    groups[classify(pr.title, pr.labels)].push({ title: pr.title, author: pr.author || "unknown" });
  }
  for (const issue of issues.filter((i) => i.status === "done")) {
    groups[classify(issue.title, issue.labels)].push({ title: issue.title, author: issue.author || "unknown" });
  }
  return groups;
}

/** Build release-notes Markdown from grouped changelog data. */
export function buildReleaseNotes({ version, name, date, repo, groups }) {
  const lines = [`# ${version}${name ? ` — ${name}` : ""}`, ""];
  if (repo) lines.push(`Repository: \`${repo}\``, "");
  if (date) lines.push(`Released: ${date}`, "");
  let any = false;
  for (const [section, items] of Object.entries(groups)) {
    if (!items.length) continue;
    any = true;
    lines.push(`## ${section}`, "");
    for (const item of items) lines.push(`- ${item.title} (@${item.author})`);
    lines.push("");
  }
  if (!any) lines.push("_No merged PRs or completed issues yet — merge work, then regenerate._", "");
  lines.push("## Contributors", "", "Thanks to everyone who reported, reviewed and shipped this release.", "");
  return lines.join("\n");
}

/** Contributor leaderboard derived from issues + PRs. */
export function contributorStats(issues = [], prs = []) {
  const map = new Map();
  const ensure = (name) => {
    const key = (name || "unknown").trim() || "unknown";
    if (!map.has(key)) map.set(key, { name: key, issues: 0, prs: 0, merged: 0, total: 0 });
    return map.get(key);
  };
  for (const issue of issues) { const c = ensure(issue.author); c.issues += 1; c.total += 1; }
  for (const pr of prs) {
    const c = ensure(pr.author);
    c.prs += 1; c.total += 1;
    if (pr.status === "merged") c.merged += 1;
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/** Count items created per ISO week for the last `weeks` weeks (oldest first). */
export function weeklyCounts(items, weeks = 8, now = Date.now()) {
  const buckets = Array.from({ length: weeks }, (_, i) => {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((weeks - 1 - i) * 7 + 6));
    return { label: start.toISOString().slice(5, 10), start: start.getTime(), count: 0 };
  });
  for (const item of items) {
    const t = new Date(item.createdAt).getTime();
    if (Number.isNaN(t)) continue;
    for (let i = buckets.length - 1; i >= 0; i -= 1) {
      if (t >= buckets[i].start) { buckets[i].count += 1; break; }
    }
  }
  return buckets.map(({ label, count }) => ({ label, count }));
}

/** Age buckets (days) for a list of open items. */
export function ageBuckets(items, now = Date.now()) {
  const buckets = [
    { label: "0–2 days", count: 0 }, { label: "3–7 days", count: 0 },
    { label: "8–30 days", count: 0 }, { label: "30+ days", count: 0 },
  ];
  for (const item of items) {
    const days = Math.max(0, (now - new Date(item.createdAt).getTime()) / 86400000);
    if (days <= 2) buckets[0].count += 1;
    else if (days <= 7) buckets[1].count += 1;
    else if (days <= 30) buckets[2].count += 1;
    else buckets[3].count += 1;
  }
  return buckets;
}

/**
 * Maintainer load heuristic. Transparent and deliberately simple:
 * score = open/capacity ratio, oldest-item age, and inflow trend.
 * Returns {score 0-100, level: ok|busy|overloaded, reasons[]}.
 */
export function loadHeuristic({ openCount, capacity = 25, oldestDays = 0, inflowThisWeek = 0, inflowLastWeek = 0 }) {
  const reasons = [];
  let score = 0;
  const ratio = capacity > 0 ? openCount / capacity : 0;
  score += Math.min(55, Math.round(ratio * 45));
  if (ratio > 1) reasons.push(`${openCount} open items exceed your stated capacity of ${capacity}.`);
  else if (ratio > 0.7) reasons.push(`Open items (${openCount}) are near your capacity of ${capacity}.`);
  if (oldestDays >= 30) { score += 25; reasons.push(`Oldest open item is ${Math.round(oldestDays)} days old.`); }
  else if (oldestDays >= 14) { score += 15; reasons.push(`Oldest open item is ${Math.round(oldestDays)} days old.`); }
  else if (oldestDays >= 7) { score += 8; }
  if (inflowThisWeek > inflowLastWeek && inflowThisWeek >= 5) {
    score += 20;
    reasons.push(`Inflow rose to ${inflowThisWeek} new items this week (from ${inflowLastWeek}).`);
  }
  score = Math.min(100, score);
  const level = score >= 70 ? "overloaded" : score >= 40 ? "busy" : "ok";
  return { score, level, reasons };
}

/** Parse imported issue/PR JSON defensively. Throws with a friendly message. */
export function parseImportJson(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("That is not valid JSON. Check for trailing commas or missing quotes."); }
  if (!Array.isArray(data)) throw new Error("Expected a JSON array, e.g. [{\"title\":\"...\"}].");
  const valid = data.filter((d) => d && typeof d.title === "string" && d.title.trim());
  if (!valid.length) throw new Error("No items with a title were found in that JSON.");
  return valid;
}

/** Normalise a raw imported issue into the internal shape. */
export function normaliseIssue(raw, rules = [], idFactory = () => Math.random().toString(36).slice(2, 10)) {
  const labels = mergeLabels(
    Array.isArray(raw.labels) ? raw.labels : [],
    suggestLabels(raw.title, raw.body || ""),
    applyRules(raw.title, raw.body || "", rules),
  );
  const status = ISSUE_STATUSES.some((s) => s.id === raw.status) ? raw.status : "triage";
  const severity = ["low", "medium", "high", "critical"].includes(raw.severity) ? raw.severity : "medium";
  const created = raw.createdAt && !Number.isNaN(new Date(raw.createdAt).getTime())
    ? new Date(raw.createdAt).toISOString() : new Date().toISOString();
  return {
    id: String(raw.id || idFactory()),
    title: String(raw.title).trim(),
    body: String(raw.body || ""),
    author: String(raw.author || "unknown"),
    labels, severity, status,
    reactions: Math.max(0, Number(raw.reactions) || 0),
    createdAt: created,
    demo: Boolean(raw.demo),
  };
}

/** Normalise a raw imported PR into the internal shape. */
export function normalisePr(raw, idFactory = () => Math.random().toString(36).slice(2, 10)) {
  const tests = ["passed", "failed", "none"].includes(raw.tests)
    ? raw.tests
    : raw.testsPassed === true ? "passed" : raw.testsPassed === false ? "failed" : "none";
  const created = raw.createdAt && !Number.isNaN(new Date(raw.createdAt).getTime())
    ? new Date(raw.createdAt).toISOString() : new Date().toISOString();
  return {
    id: String(raw.id || idFactory()),
    title: String(raw.title).trim(),
    author: String(raw.author || "unknown"),
    status: PR_STATUSES.includes(raw.status) ? raw.status : "open",
    filesChanged: Math.max(0, Number(raw.filesChanged ?? raw.files) || 0),
    linesChanged: Math.max(0, Number(raw.linesChanged ?? raw.lines) || 0),
    tests,
    labels: mergeLabels(Array.isArray(raw.labels) ? raw.labels : []),
    checklist: Array.isArray(raw.checklist) ? raw.checklist.map(Boolean) : REVIEW_CHECKLIST.map(() => false),
    createdAt: created,
    demo: Boolean(raw.demo),
  };
}

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

export function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function ageInDays(iso, now = Date.now()) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86400000) || 0);
}

/** Debounce helper for search inputs. */
export function debounce(fn, wait = 180) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), wait); };
}
