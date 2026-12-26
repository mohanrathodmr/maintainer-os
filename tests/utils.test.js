import { test } from "node:test";
import assert from "node:assert/strict";
import {
  suggestLabels, applyRules, mergeLabels, priorityScore, priorityBand,
  jaccardSimilarity, findDuplicates, prRiskScore, groupChangelog,
  buildReleaseNotes, contributorStats, weeklyCounts, ageBuckets,
  loadHeuristic, parseImportJson, normaliseIssue, normalisePr, tokenize,
} from "../assets/js/utils.js";

const NOW = new Date("2026-12-26T00:00:00Z").getTime();
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();

test("suggestLabels detects bug from crash keywords", () => {
  assert.ok(suggestLabels("App crashes on save", "blank screen").includes("bug"));
});
test("suggestLabels detects feature, docs and question", () => {
  assert.ok(suggestLabels("Feature request: dark mode", "").includes("feature"));
  assert.ok(suggestLabels("README typo in guide", "").includes("docs"));
  assert.ok(suggestLabels("How do I export?", "").includes("question"));
});
test("suggestLabels returns empty for neutral text", () => {
  assert.deepEqual(suggestLabels("Weekly sync notes", "agenda attached"), []);
});
test("applyRules matches keyword case-insensitively", () => {
  const rules = [{ keyword: "Dark Mode", label: "feature" }];
  assert.deepEqual(applyRules("please add dark mode", "", rules), ["feature"]);
  assert.deepEqual(applyRules("unrelated", "", rules), []);
});
test("mergeLabels dedupes and normalises", () => {
  assert.deepEqual(mergeLabels(["Bug", " docs "], ["bug", "feature"]), ["bug", "docs", "feature"]);
});
test("priorityScore: critical + old + reacted + unlabelled caps at 100", () => {
  const s = priorityScore({ severity: "critical", createdAt: daysAgo(60), reactions: 50, labels: [] }, NOW);
  assert.equal(s, 100);
});
test("priorityScore: low fresh labelled issue scores low", () => {
  const s = priorityScore({ severity: "low", createdAt: daysAgo(0), reactions: 0, labels: ["docs"] }, NOW);
  assert.equal(s, 8);
  assert.equal(priorityBand(s), "low");
});
test("priorityScore: medium 10-day issue with 5 reactions", () => {
  // 18 severity + 10 age + 10 reactions + 0 labelled = 38
  const s = priorityScore({ severity: "medium", createdAt: daysAgo(10), reactions: 5, labels: ["bug"] }, NOW);
  assert.equal(s, 38);
});
test("priorityBand thresholds", () => {
  assert.equal(priorityBand(70), "high");
  assert.equal(priorityBand(69), "med");
  assert.equal(priorityBand(39), "low");
});
test("jaccardSimilarity: identical text = 1, disjoint = 0", () => {
  assert.equal(jaccardSimilarity("crash on export", "crash on export"), 1);
  assert.equal(jaccardSimilarity("crash export pdf", "dark mode theme"), 0);
});
test("jaccardSimilarity: near-duplicate titles score above threshold", () => {
  const sim = jaccardSimilarity(
    "App crashes when exporting an empty note to PDF blank screen",
    "Crash on PDF export with empty document blank screen",
  );
  assert.ok(sim >= 0.3, `expected >=0.3 got ${sim}`);
});
test("tokenize removes stopwords and punctuation", () => {
  assert.deepEqual([...tokenize("The crash, on export!")].sort(), ["crash", "export"]);
});
test("findDuplicates flags similar open issues, ignores done", () => {
  const issues = [
    { id: "1", title: "Crash exporting empty note to PDF", body: "blank screen", status: "triage" },
    { id: "2", title: "Crash exporting empty document to PDF", body: "blank screen", status: "triage" },
    { id: "3", title: "Crash exporting empty note to PDF", body: "blank screen", status: "done" },
    { id: "4", title: "Dark mode request", body: "theme", status: "triage" },
  ];
  const pairs = findDuplicates(issues, 0.45);
  assert.equal(pairs.length, 1);
  assert.deepEqual([pairs[0].aId, pairs[0].bId], ["1", "2"]);
});
test("prRiskScore: huge PR with failing tests is high risk", () => {
  assert.ok(prRiskScore({ linesChanged: 2000, filesChanged: 20, tests: "failed" }) >= 95);
});
test("prRiskScore: small tested PR is low risk", () => {
  assert.equal(prRiskScore({ linesChanged: 40, filesChanged: 2, tests: "passed" }), 7);
});
test("prRiskScore: no tests adds penalty", () => {
  const withTests = prRiskScore({ linesChanged: 100, filesChanged: 4, tests: "passed" });
  const noTests = prRiskScore({ linesChanged: 100, filesChanged: 4, tests: "none" });
  assert.equal(noTests - withTests, 22);
});
test("groupChangelog groups merged PRs and done issues only", () => {
  const groups = groupChangelog(
    [
      { title: "Fix login crash", author: "ana", status: "merged" },
      { title: "Add dark mode", author: "sam", status: "merged" },
      { title: "WIP experiment", author: "sam", status: "open" },
    ],
    [{ title: "Update README guide", author: "lee", status: "done", labels: ["docs"] }],
  );
  assert.equal(groups.Fixes.length, 1);
  assert.equal(groups.Features.length, 1);
  assert.equal(groups.Docs.length, 1);
  assert.equal(groups.Other.length, 0);
});
test("buildReleaseNotes produces grouped markdown", () => {
  const md = buildReleaseNotes({
    version: "v1.2.0", name: "Winter", date: "26 Dec 2026", repo: "a/b",
    groups: { Features: [{ title: "Add dark mode", author: "sam" }], Fixes: [], Docs: [], Other: [] },
  });
  assert.match(md, /# v1\.2\.0 — Winter/);
  assert.match(md, /## Features/);
  assert.match(md, /- Add dark mode \(@sam\)/);
});
test("contributorStats aggregates and sorts", () => {
  const stats = contributorStats(
    [{ author: "ana" }, { author: "ana" }, { author: "lee" }],
    [{ author: "ana", status: "merged" }, { author: "lee", status: "open" }],
  );
  assert.equal(stats[0].name, "ana");
  assert.equal(stats[0].total, 3);
  assert.equal(stats[0].merged, 1);
});
test("weeklyCounts buckets by week", () => {
  const items = [{ createdAt: daysAgo(0) }, { createdAt: daysAgo(1) }, { createdAt: daysAgo(10) }];
  const weeks = weeklyCounts(items, 4, NOW);
  assert.equal(weeks.length, 4);
  assert.equal(weeks[3].count, 2);
  assert.equal(weeks.reduce((s, w) => s + w.count, 0), 3);
});
test("ageBuckets counts correctly", () => {
  const buckets = ageBuckets(
    [{ createdAt: daysAgo(1) }, { createdAt: daysAgo(5) }, { createdAt: daysAgo(20) }, { createdAt: daysAgo(90) }],
    NOW,
  );
  assert.deepEqual(buckets.map((b) => b.count), [1, 1, 1, 1]);
});
test("loadHeuristic: overloaded when far beyond capacity and stale", () => {
  const load = loadHeuristic({ openCount: 60, capacity: 25, oldestDays: 45, inflowThisWeek: 9, inflowLastWeek: 2 });
  assert.equal(load.level, "overloaded");
  assert.ok(load.reasons.length >= 2);
});
test("loadHeuristic: ok when workload is small and fresh", () => {
  const load = loadHeuristic({ openCount: 3, capacity: 25, oldestDays: 2, inflowThisWeek: 1, inflowLastWeek: 2 });
  assert.equal(load.level, "ok");
});
test("parseImportJson validates input", () => {
  assert.equal(parseImportJson('[{"title":"x"}]').length, 1);
  assert.throws(() => parseImportJson("not json"), /not valid JSON/);
  assert.throws(() => parseImportJson('{"title":"x"}'), /array/);
  assert.throws(() => parseImportJson('[{"body":"no title"}]'), /title/);
});
test("normaliseIssue applies auto-labels, rules and defaults", () => {
  const issue = normaliseIssue(
    { title: "Crash in dark mode settings" },
    [{ keyword: "dark mode", label: "feature" }],
    () => "fixed-id",
  );
  assert.equal(issue.id, "fixed-id");
  assert.ok(issue.labels.includes("bug"));
  assert.ok(issue.labels.includes("feature"));
  assert.equal(issue.status, "triage");
  assert.equal(issue.severity, "medium");
});
test("normalisePr maps testsPassed and defaults checklist", () => {
  const pr = normalisePr({ title: "Add cache", testsPassed: true, files: 3, lines: 90 }, () => "pr1");
  assert.equal(pr.tests, "passed");
  assert.equal(pr.filesChanged, 3);
  assert.equal(pr.linesChanged, 90);
  assert.equal(pr.checklist.length, 6);
  assert.ok(pr.checklist.every((c) => c === false));
});

import { explainPriority, explainRisk } from "../assets/js/utils.js";

test("explainPriority: factor points sum to the score", () => {
  const issue = { severity: "high", createdAt: daysAgo(6), reactions: 4, labels: ["bug"] };
  const { score, factors } = explainPriority(issue, NOW);
  assert.equal(factors.reduce((s, f) => s + f.points, 0), score);
  assert.equal(score, priorityScore(issue, NOW));
});
test("explainPriority: each factor is capped at its max", () => {
  const { factors } = explainPriority(
    { severity: "critical", createdAt: daysAgo(365), reactions: 999, labels: [] }, NOW);
  for (const f of factors) assert.ok(f.points <= f.max, `${f.key} exceeds max`);
  assert.deepEqual(factors.map((f) => f.points), [40, 25, 20, 15]);
});
test("explainPriority: unlabelled bonus disappears once labelled", () => {
  const base = { severity: "medium", createdAt: daysAgo(0), reactions: 0 };
  const unlabelled = explainPriority({ ...base, labels: [] }, NOW);
  const labelled = explainPriority({ ...base, labels: ["bug"] }, NOW);
  assert.equal(unlabelled.score - labelled.score, 15);
  assert.match(unlabelled.factors[3].label, /Not triaged/);
});
test("explainPriority: worked example from docs/METHOD.md", () => {
  // Critical crash, 2 days old, 9 reactions, unlabelled = 40+2+18+15 = 75
  const { score } = explainPriority(
    { severity: "critical", createdAt: daysAgo(2), reactions: 9, labels: [] }, NOW);
  assert.equal(score, 75);
  assert.equal(priorityBand(score), "high");
});
test("explainRisk: factor points sum to score, tests factor correct", () => {
  const pr = { linesChanged: 940, filesChanged: 14, tests: "passed" };
  const { score, factors } = explainRisk(pr);
  assert.equal(factors.reduce((s, f) => s + f.points, 0), score);
  assert.equal(factors[2].points, 0);
  assert.equal(explainRisk({ ...pr, tests: "failed" }).factors[2].points, 30);
  assert.equal(explainRisk({ ...pr, tests: "none" }).factors[2].points, 22);
});
