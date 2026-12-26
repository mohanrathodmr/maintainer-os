#!/usr/bin/env python3
"""MaintainerOS CLI — triage issues and score PRs from the terminal.

A dependency-free (Python 3.9+ standard library only) companion to the
MaintainerOS web console. It mirrors the exact scoring model documented in
docs/METHOD.md and implemented in assets/js/utils.js, so a score printed
here matches the score shown in the browser:

    priority = severity (<=40) + age days (<=25) + reactions*2 (<=20)
               + 15 if the issue has no labels yet
    risk     = lines/20 (<=45) + files*2.5 (<=25)
               + 30 failing tests / 22 no tests / 0 passing

Usage:
    python3 cli/maintaineros_cli.py triage issues.json
    python3 cli/maintaineros_cli.py triage issues.json --format json
    python3 cli/maintaineros_cli.py duplicates issues.json
    python3 cli/maintaineros_cli.py risk prs.json
    cat issues.json | python3 cli/maintaineros_cli.py triage -

Input is the same JSON array the web console imports; only "title" is
required per item. Nothing is uploaded anywhere — files are read locally.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

# Mirrors LABEL_KEYWORDS in assets/js/utils.js — keep the two in sync.
LABEL_KEYWORDS: dict[str, list[str]] = {
    "bug": ["bug", "crash", "error", "broken", "fails", "failing",
            "exception", "regression", "not working", "freeze", "blank screen"],
    "feature": ["feature", "request", "add support", "enhancement",
                "would be nice", "proposal", "new option", "allow"],
    "docs": ["docs", "documentation", "readme", "typo", "example",
             "guide", "tutorial", "comment in code"],
    "question": ["how do i", "how to", "question", "help", "why does",
                 "is it possible", "confused", "?"],
    "performance": ["slow", "performance", "memory leak", "lag", "timeout", "cpu"],
    "security": ["security", "vulnerability", "xss", "injection",
                 "token leak", "cve"],
}

SEVERITY_POINTS = {"critical": 40, "high": 30, "medium": 18, "low": 8}

STOPWORDS = {
    "the", "a", "an", "is", "it", "to", "of", "in", "on", "when", "and",
    "or", "for", "with", "this", "that", "i", "my", "me", "not", "does",
}


def suggest_labels(title: str = "", body: str = "") -> list[str]:
    """Suggest labels from issue text using keyword matching."""
    text = f"{title} {body}".lower()
    return [label for label, words in LABEL_KEYWORDS.items()
            if any(word in text for word in words)]


def merge_labels(*lists: Optional[Iterable[Any]]) -> list[str]:
    """Merge label lists: de-duplicated, order-preserving, lowercased."""
    out: list[str] = []
    for items in lists:
        for raw in items or []:
            label = str(raw).strip().lower()
            if label and label not in out:
                out.append(label)
    return out


def _parse_date(value: Any) -> Optional[datetime]:
    if not value:
        return None
    text = str(value).strip().replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def age_in_days(created_at: Any, now: Optional[datetime] = None) -> int:
    created = _parse_date(created_at)
    if created is None:
        return 0
    now = now or datetime.now(timezone.utc)
    return max(0, (now - created).days)


def explain_priority(issue: dict[str, Any],
                     now: Optional[datetime] = None) -> dict[str, Any]:
    """Priority score (0-100) with the per-factor breakdown."""
    severity = issue.get("severity") if issue.get("severity") in SEVERITY_POINTS else "medium"
    age = age_in_days(issue.get("createdAt"), now)
    try:
        reactions = max(0, int(issue.get("reactions") or 0))
    except (TypeError, ValueError):
        reactions = 0
    labels = merge_labels(issue.get("labels"))
    factors = [
        {"key": "severity", "label": f"Severity: {severity}",
         "points": SEVERITY_POINTS[severity], "max": 40},
        {"key": "age", "label": f"Waiting {age} day{'s' if age != 1 else ''}",
         "points": min(25, age), "max": 25},
        {"key": "reactions", "label": f"{reactions} reactions from users",
         "points": min(20, reactions * 2), "max": 20},
        {"key": "triage",
         "label": "Not triaged yet (no labels)" if not labels else "Already labelled",
         "points": 15 if not labels else 0, "max": 15},
    ]
    return {"score": min(100, sum(f["points"] for f in factors)), "factors": factors}


def priority_score(issue: dict[str, Any],
                   now: Optional[datetime] = None) -> int:
    return explain_priority(issue, now)["score"]


def priority_band(score: int) -> str:
    return "high" if score >= 70 else "med" if score >= 40 else "low"


def tokenize(text: str = "") -> set[str]:
    words = re.sub(r"[^a-z0-9\s]", " ", str(text).lower()).split()
    return {w for w in words if len(w) > 2 and w not in STOPWORDS}


def jaccard_similarity(a: str, b: str) -> float:
    set_a, set_b = tokenize(a), tokenize(b)
    if not set_a or not set_b:
        return 0.0
    return len(set_a & set_b) / len(set_a | set_b)


def find_duplicates(issues: list[dict[str, Any]],
                    threshold: float = 0.45) -> list[dict[str, Any]]:
    """Likely duplicate pairs among open issues, most similar first."""
    open_issues = [i for i in issues if i.get("status") != "done"]
    pairs = []
    for i in range(len(open_issues)):
        for j in range(i + 1, len(open_issues)):
            a, b = open_issues[i], open_issues[j]
            sim = jaccard_similarity(
                f"{a.get('title', '')} {a.get('body', '')}",
                f"{b.get('title', '')} {b.get('body', '')}")
            if sim >= threshold:
                pairs.append({"a": a.get("title", ""), "b": b.get("title", ""),
                              "similarity": round(sim, 3)})
    return sorted(pairs, key=lambda p: p["similarity"], reverse=True)


def explain_risk(pr: dict[str, Any]) -> dict[str, Any]:
    """PR review risk score (0-100) with the per-factor breakdown."""
    def _num(key: str) -> int:
        try:
            return max(0, int(pr.get(key) or 0))
        except (TypeError, ValueError):
            return 0

    lines, files = _num("linesChanged"), _num("filesChanged")
    tests = pr.get("tests")
    if tests not in ("passed", "failed", "none"):
        # Accept the web importer's boolean shorthand too.
        tests = "passed" if pr.get("testsPassed") else "none"
    factors = [
        {"key": "size", "label": f"{lines} lines changed",
         "points": min(45, round(lines / 20)), "max": 45},
        {"key": "spread", "label": f"{files} files touched",
         "points": min(25, round(files * 2.5)), "max": 25},
        {"key": "tests",
         "label": {"failed": "Tests failing", "none": "No tests"}.get(tests, "Tests passing"),
         "points": {"failed": 30, "none": 22}.get(tests, 0), "max": 30},
    ]
    return {"score": min(100, sum(f["points"] for f in factors)), "factors": factors}


def triage_issues(issues: list[dict[str, Any]],
                  now: Optional[datetime] = None) -> list[dict[str, Any]]:
    """Label and score every issue, highest priority first."""
    rows = []
    for issue in issues:
        labels = merge_labels(issue.get("labels"),
                              suggest_labels(issue.get("title", ""),
                                             issue.get("body", "")))
        # Score against the labels the issue arrived with, exactly like the
        # web console: unlabelled issues earn the triage bonus.
        explained = explain_priority(issue, now)
        rows.append({
            "title": str(issue.get("title", "")).strip(),
            "author": issue.get("author", ""),
            "severity": issue.get("severity", "medium"),
            "labels": labels,
            "priority": explained["score"],
            "band": priority_band(explained["score"]),
            "factors": explained["factors"],
        })
    return sorted(rows, key=lambda r: r["priority"], reverse=True)


def load_items(path: str) -> list[dict[str, Any]]:
    raw = sys.stdin.read() if path == "-" else Path(path).read_text(encoding="utf-8")
    data = json.loads(raw)
    if isinstance(data, dict):  # tolerate {"issues": [...]} / {"prs": [...]}
        for key in ("issues", "prs", "items"):
            if isinstance(data.get(key), list):
                data = data[key]
                break
    if not isinstance(data, list):
        raise ValueError("expected a JSON array of items")
    return [item for item in data if isinstance(item, dict) and item.get("title")]


def _print_table(rows: list[dict[str, Any]], score_key: str) -> None:
    for row in rows:
        labels = ", ".join(row.get("labels", [])) or "unlabelled"
        print(f"{row[score_key]:>3}  [{row['band']:<4}]  {row['title']}")
        print(f"     labels: {labels}")


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="maintaineros",
        description="Triage issues and score PRs with the MaintainerOS model.")
    sub = parser.add_subparsers(dest="command", required=True)
    for name, help_text in (
            ("triage", "label + priority-score issues, highest first"),
            ("duplicates", "flag likely duplicate issue pairs"),
            ("risk", "risk-score pull requests, highest first")):
        cmd = sub.add_parser(name, help=help_text)
        cmd.add_argument("file", help="JSON file to read ('-' for stdin)")
        cmd.add_argument("--format", choices=("table", "json"), default="table")
        cmd.add_argument("--threshold", type=float, default=0.45,
                         help="duplicate similarity threshold (duplicates only)")
    args = parser.parse_args(argv)

    try:
        items = load_items(args.file)
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"error: could not read {args.file}: {exc}", file=sys.stderr)
        return 2
    if not items:
        print("No items with a title found — nothing to do.")
        return 0

    if args.command == "triage":
        rows = triage_issues(items)
        if args.format == "json":
            print(json.dumps(rows, indent=2))
        else:
            _print_table(rows, "priority")
    elif args.command == "duplicates":
        pairs = find_duplicates(items, args.threshold)
        if args.format == "json":
            print(json.dumps(pairs, indent=2))
        elif not pairs:
            print(f"No duplicate pairs at >= {args.threshold:.0%} similarity.")
        else:
            for pair in pairs:
                print(f"{pair['similarity']:.0%} similar:")
                print(f"  A: {pair['a']}\n  B: {pair['b']}")
    else:  # risk
        rows = [{"title": str(pr.get("title", "")).strip(),
                 "author": pr.get("author", ""),
                 "risk": explain_risk(pr)["score"],
                 "band": priority_band(explain_risk(pr)["score"]),
                 "factors": explain_risk(pr)["factors"]} for pr in items]
        rows.sort(key=lambda r: r["risk"], reverse=True)
        if args.format == "json":
            print(json.dumps(rows, indent=2))
        else:
            for row in rows:
                why = ", ".join(f"{f['label']} +{f['points']}" for f in row["factors"])
                print(f"{row['risk']:>3}  [{row['band']:<4}]  {row['title']}")
                print(f"     {why}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
