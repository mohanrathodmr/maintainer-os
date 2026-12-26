/**
 * MaintainerOS — state store with localStorage persistence and demo seed.
 */
import { normaliseIssue, normalisePr, REVIEW_CHECKLIST } from "./utils.js";

export const STORAGE_KEY = "maintainer-os-v1";

export function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

/** Demo data — every record flagged demo:true and labelled in the UI. */
export function demoData() {
  const rules = [
    { id: uid(), keyword: "crash", label: "bug", demo: true },
    { id: uid(), keyword: "dark mode", label: "feature", demo: true },
    { id: uid(), keyword: "readme", label: "docs", demo: true },
  ];
  const rawIssues = [
    { title: "App crashes when exporting an empty note to PDF", body: "Steps: create empty note, tap export, app crashes with a blank screen.", author: "ana-dev", severity: "critical", reactions: 9, createdAt: daysAgo(2), status: "triage" },
    { title: "Crash on PDF export with empty document", body: "Exporting an empty note to PDF causes a crash and blank screen every time.", author: "rohit-k", severity: "high", reactions: 4, createdAt: daysAgo(1), status: "triage" },
    { title: "Feature request: dark mode for the editor", body: "Would be nice to have a dark mode option for night work.", author: "sara.codes", severity: "medium", reactions: 14, createdAt: daysAgo(12), status: "triaged" },
    { title: "README installation steps are outdated", body: "The docs say npm install but the project moved to pnpm. Typo in the guide too.", author: "lee-park", severity: "low", reactions: 2, createdAt: daysAgo(20), status: "triaged" },
    { title: "How do I sync notes between two devices?", body: "Question: is it possible to sync without an account? Confused by the settings.", author: "newuser99", severity: "low", reactions: 1, createdAt: daysAgo(5), status: "triage" },
    { title: "Search is very slow with 500+ notes", body: "Performance problem: typing in search lags badly, CPU spikes, timeout feeling.", author: "ana-dev", severity: "high", reactions: 7, createdAt: daysAgo(9), status: "progress" },
    { title: "Add keyboard shortcut to create a new note", body: "Feature: allow Ctrl+N to create a note quickly.", author: "dev-mohan", severity: "medium", reactions: 6, createdAt: daysAgo(30), status: "done", labels: ["feature"] },
    { title: "Fix typo in settings screen heading", body: "Docs typo: 'Setings' should be 'Settings'.", author: "lee-park", severity: "low", reactions: 0, createdAt: daysAgo(35), status: "done", labels: ["docs"] },
  ];
  const rawPrs = [
    { title: "Fix crash when exporting empty note", author: "ana-dev", filesChanged: 3, linesChanged: 86, tests: "passed", status: "open", createdAt: daysAgo(1) },
    { title: "Add dark mode theme to editor", author: "sara.codes", filesChanged: 14, linesChanged: 940, tests: "passed", status: "open", createdAt: daysAgo(3) },
    { title: "Refactor storage layer to IndexedDB", author: "rohit-k", filesChanged: 22, linesChanged: 2100, tests: "failed", status: "changes", createdAt: daysAgo(6) },
    { title: "Update README install steps for pnpm", author: "lee-park", filesChanged: 1, linesChanged: 18, tests: "none", status: "merged", createdAt: daysAgo(15) },
    { title: "Add keyboard shortcut for new note", author: "dev-mohan", filesChanged: 4, linesChanged: 120, tests: "passed", status: "merged", createdAt: daysAgo(28) },
    { title: "Speed up search with an inverted index", author: "ana-dev", filesChanged: 7, linesChanged: 430, tests: "passed", status: "approved", createdAt: daysAgo(2) },
  ];
  return {
    issues: rawIssues.map((r) => normaliseIssue({ ...r, demo: true }, rules, uid)),
    prs: rawPrs.map((r) => normalisePr({ ...r, demo: true }, uid)),
    rules,
    release: { version: "", name: "", date: "", checklist: [] },
    settings: { repo: "your-name/your-repo", maintainer: "", capacity: 25 },
  };
}

export function emptyState() {
  return {
    issues: [], prs: [], rules: [],
    release: { version: "", name: "", date: "", checklist: [] },
    settings: { repo: "", maintainer: "", capacity: 25 },
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: demoData(), firstRun: true };
    const parsed = JSON.parse(raw);
    const base = emptyState();
    return {
      state: {
        issues: Array.isArray(parsed.issues) ? parsed.issues : base.issues,
        prs: Array.isArray(parsed.prs) ? parsed.prs : base.prs,
        rules: Array.isArray(parsed.rules) ? parsed.rules : base.rules,
        release: { ...base.release, ...(parsed.release || {}) },
        settings: { ...base.settings, ...(parsed.settings || {}) },
      },
      firstRun: false,
    };
  } catch {
    return { state: demoData(), firstRun: true };
  }
}

export function saveState(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage full/blocked */ }
}

export function storageSizeKb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || "";
    return (new Blob([raw]).size / 1024).toFixed(1);
  } catch { return "0"; }
}

/** Validate + normalise an imported workspace object. Throws on bad shape. */
export function importWorkspace(data) {
  if (!data || typeof data !== "object") throw new Error("Workspace file must be a JSON object.");
  const rules = Array.isArray(data.rules)
    ? data.rules.filter((r) => r && r.keyword && r.label)
      .map((r) => ({ id: String(r.id || uid()), keyword: String(r.keyword), label: String(r.label), demo: Boolean(r.demo) }))
    : [];
  return {
    issues: (Array.isArray(data.issues) ? data.issues : [])
      .filter((i) => i && i.title).map((i) => normaliseIssue(i, [], uid)),
    prs: (Array.isArray(data.prs) ? data.prs : [])
      .filter((p) => p && p.title).map((p) => normalisePr(p, uid)),
    rules,
    release: {
      version: String(data.release?.version || ""),
      name: String(data.release?.name || ""),
      date: String(data.release?.date || ""),
      checklist: Array.isArray(data.release?.checklist) ? data.release.checklist.map(Boolean) : [],
    },
    settings: {
      repo: String(data.settings?.repo || ""),
      maintainer: String(data.settings?.maintainer || ""),
      capacity: Math.max(1, Number(data.settings?.capacity) || 25),
    },
  };
}

export { REVIEW_CHECKLIST };
