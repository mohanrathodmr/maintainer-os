"""Unit tests for the MaintainerOS CLI (stdlib unittest, no dependencies).

Run:  python3 -m unittest discover -s cli -v
The expected scores mirror tests/utils.test.js so the Python and
JavaScript implementations of the model cannot silently drift apart.
"""

import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import maintaineros_cli as cli  # noqa: E402

NOW = datetime(2026, 12, 26, tzinfo=timezone.utc)
ROOT = Path(__file__).resolve().parent.parent


class TestLabels(unittest.TestCase):
    def test_suggests_bug_for_crash(self):
        self.assertIn("bug", cli.suggest_labels("App crashes on save", ""))

    def test_suggests_docs_and_question(self):
        labels = cli.suggest_labels("How do I fix the README typo?", "")
        self.assertIn("docs", labels)
        self.assertIn("question", labels)

    def test_merge_labels_dedupes_and_lowercases(self):
        self.assertEqual(cli.merge_labels(["Bug", " bug "], ["docs", ""]),
                         ["bug", "docs"])


class TestPriority(unittest.TestCase):
    def test_worked_example_matches_js_model(self):
        # critical (40) + 10 days old (10) + 5 reactions (10) + unlabelled (15)
        issue = {"title": "Crash", "severity": "critical", "reactions": 5,
                 "createdAt": "2026-12-16", "labels": []}
        self.assertEqual(cli.priority_score(issue, NOW), 75)

    def test_factors_sum_to_score_and_are_capped(self):
        issue = {"title": "Old", "severity": "low", "reactions": 999,
                 "createdAt": "2020-01-01", "labels": ["bug"]}
        explained = cli.explain_priority(issue, NOW)
        self.assertEqual(sum(f["points"] for f in explained["factors"]),
                         explained["score"])
        for factor in explained["factors"]:
            self.assertLessEqual(factor["points"], factor["max"])

    def test_unknown_severity_defaults_to_medium(self):
        issue = {"title": "X", "severity": "spicy", "labels": ["bug"]}
        self.assertEqual(cli.priority_score(issue, NOW), 18)

    def test_band_thresholds(self):
        self.assertEqual(cli.priority_band(70), "high")
        self.assertEqual(cli.priority_band(40), "med")
        self.assertEqual(cli.priority_band(39), "low")


class TestDuplicatesAndRisk(unittest.TestCase):
    def test_finds_near_duplicate_pair(self):
        issues = [
            {"title": "Crash when exporting note to PDF", "status": "triage"},
            {"title": "Exporting a note to PDF crashes the app", "status": "triage"},
            {"title": "Add dark mode theme", "status": "triage"},
        ]
        pairs = cli.find_duplicates(issues)
        self.assertEqual(len(pairs), 1)
        self.assertGreaterEqual(pairs[0]["similarity"], 0.45)

    def test_done_issues_are_ignored(self):
        issues = [{"title": "Crash on save", "status": "done"},
                  {"title": "Crash on save", "status": "done"}]
        self.assertEqual(cli.find_duplicates(issues), [])

    def test_risk_model_matches_js(self):
        # 900 lines -> 45, 10 files -> 25, failing tests -> 30 = 100
        pr = {"title": "Big", "linesChanged": 900, "filesChanged": 10,
              "tests": "failed"}
        self.assertEqual(cli.explain_risk(pr)["score"], 100)

    def test_risk_accepts_tests_passed_boolean(self):
        pr = {"title": "Small", "linesChanged": 20, "filesChanged": 1,
              "testsPassed": True}
        self.assertEqual(cli.explain_risk(pr)["score"], 1 + 2)


class TestTriageAndCli(unittest.TestCase):
    def test_triage_sorts_by_priority_and_labels(self):
        rows = cli.triage_issues([
            {"title": "README typo", "severity": "low", "labels": ["docs"]},
            {"title": "Crash on save", "severity": "critical", "reactions": 9},
        ], NOW)
        self.assertEqual(rows[0]["title"], "Crash on save")
        self.assertIn("bug", rows[0]["labels"])
        self.assertEqual(rows[0]["band"], "high")

    def test_cli_end_to_end_json_output(self):
        payload = [{"title": "Crash on save", "severity": "high", "reactions": 3}]
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as fh:
            json.dump(payload, fh)
            path = fh.name
        result = subprocess.run(
            [sys.executable, str(ROOT / "cli" / "maintaineros_cli.py"),
             "triage", path, "--format", "json"],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        rows = json.loads(result.stdout)
        self.assertEqual(rows[0]["title"], "Crash on save")
        self.assertIn("bug", rows[0]["labels"])

    def test_cli_missing_file_is_a_clean_error(self):
        result = subprocess.run(
            [sys.executable, str(ROOT / "cli" / "maintaineros_cli.py"),
             "triage", "/nonexistent/issues.json"],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 2)
        self.assertIn("error:", result.stderr)


class TestSqlSchema(unittest.TestCase):
    def test_schema_applies_and_views_work(self):
        schema = (ROOT / "sql" / "schema.sql").read_text(encoding="utf-8")
        db = sqlite3.connect(":memory:")
        db.executescript(schema)
        db.execute(
            "INSERT INTO issues (title, author, severity, status, reactions)"
            " VALUES ('Crash on save', 'ana', 'critical', 'triage', 5)")
        db.execute(
            "INSERT INTO pull_requests (title, author, status, files_changed,"
            " lines_changed, tests) VALUES ('Add cache', 'ana', 'open', 6, 240, 'passed')")
        counts = dict(db.execute(
            "SELECT status, issue_count FROM open_issues_by_status").fetchall())
        self.assertEqual(counts.get("triage"), 1)
        activity = db.execute(
            "SELECT total FROM contributor_activity WHERE author = 'ana'"
        ).fetchone()
        self.assertEqual(activity[0], 2)
        db.close()


if __name__ == "__main__":
    unittest.main()
