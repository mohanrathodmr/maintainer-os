-- MaintainerOS data model (SQLite dialect).
--
-- The web console is local-first and stores its workspace in the browser;
-- this schema is the same model expressed relationally, for anyone who
-- wants to keep maintainer data in a real database (export/import,
-- reporting, or a future sync backend). Table and column names mirror
-- docs/DATA-MODEL.md and the JSON import format.
--
-- Apply:  sqlite3 maintaineros.db < sql/schema.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS issues (
    id          INTEGER PRIMARY KEY,
    title       TEXT NOT NULL,
    body        TEXT NOT NULL DEFAULT '',
    author      TEXT NOT NULL DEFAULT '',
    severity    TEXT NOT NULL DEFAULT 'medium'
                CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    status      TEXT NOT NULL DEFAULT 'triage'
                CHECK (status IN ('triage', 'triaged', 'progress', 'done')),
    reactions   INTEGER NOT NULL DEFAULT 0 CHECK (reactions >= 0),
    is_demo     INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS labels (
    id    INTEGER PRIMARY KEY,
    name  TEXT NOT NULL UNIQUE  -- stored lowercased, like the web console
);

CREATE TABLE IF NOT EXISTS issue_labels (
    issue_id  INTEGER NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
    label_id  INTEGER NOT NULL REFERENCES labels (id) ON DELETE CASCADE,
    PRIMARY KEY (issue_id, label_id)
);

CREATE TABLE IF NOT EXISTS pull_requests (
    id             INTEGER PRIMARY KEY,
    title          TEXT NOT NULL,
    author         TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL DEFAULT 'open'
                   CHECK (status IN ('open', 'changes', 'approved', 'merged')),
    files_changed  INTEGER NOT NULL DEFAULT 0 CHECK (files_changed >= 0),
    lines_changed  INTEGER NOT NULL DEFAULT 0 CHECK (lines_changed >= 0),
    tests          TEXT NOT NULL DEFAULT 'none'
                   CHECK (tests IN ('passed', 'failed', 'none')),
    is_demo        INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
    created_at     TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Per-PR review checklist state (the six items from REVIEW_CHECKLIST).
CREATE TABLE IF NOT EXISTS pr_checklist_items (
    pr_id    INTEGER NOT NULL REFERENCES pull_requests (id) ON DELETE CASCADE,
    item     TEXT NOT NULL,
    checked  INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0, 1)),
    PRIMARY KEY (pr_id, item)
);

-- Keyword -> label automation rules.
CREATE TABLE IF NOT EXISTS rules (
    id       INTEGER PRIMARY KEY,
    keyword  TEXT NOT NULL,
    label    TEXT NOT NULL,
    is_demo  INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
    UNIQUE (keyword, label)
);

CREATE TABLE IF NOT EXISTS releases (
    id           INTEGER PRIMARY KEY,
    version      TEXT NOT NULL UNIQUE,
    name         TEXT NOT NULL DEFAULT '',
    release_date TEXT,
    notes_md     TEXT NOT NULL DEFAULT '',
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS release_checklist_items (
    release_id  INTEGER NOT NULL REFERENCES releases (id) ON DELETE CASCADE,
    item        TEXT NOT NULL,
    checked     INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0, 1)),
    PRIMARY KEY (release_id, item)
);

CREATE INDEX IF NOT EXISTS idx_issues_status   ON issues (status);
CREATE INDEX IF NOT EXISTS idx_issues_author   ON issues (author);
CREATE INDEX IF NOT EXISTS idx_prs_status      ON pull_requests (status);
CREATE INDEX IF NOT EXISTS idx_prs_author      ON pull_requests (author);
CREATE INDEX IF NOT EXISTS idx_issue_labels_label ON issue_labels (label_id);

-- Dashboard: open issues grouped by triage column.
CREATE VIEW IF NOT EXISTS open_issues_by_status AS
SELECT status, COUNT(*) AS issue_count
FROM issues
WHERE status != 'done'
GROUP BY status;

-- Contributors module: one row per author across issues and PRs.
CREATE VIEW IF NOT EXISTS contributor_activity AS
SELECT author,
       SUM(issue_count) AS issues,
       SUM(pr_count)    AS prs,
       SUM(merged_count) AS merged,
       SUM(issue_count + pr_count) AS total
FROM (
    SELECT author, COUNT(*) AS issue_count, 0 AS pr_count, 0 AS merged_count
    FROM issues WHERE author != '' GROUP BY author
    UNION ALL
    SELECT author, 0, COUNT(*),
           SUM(CASE WHEN status = 'merged' THEN 1 ELSE 0 END)
    FROM pull_requests WHERE author != '' GROUP BY author
)
GROUP BY author
ORDER BY total DESC;
