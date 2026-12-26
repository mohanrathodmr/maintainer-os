/**
 * MaintainerOS — application wiring (DOM, events, rendering).
 * Pure logic lives in utils.js, persistence in store.js, charts in charts.js.
 */
import {
  ISSUE_STATUSES, REVIEW_CHECKLIST, RELEASE_CHECKLIST,
  suggestLabels, applyRules, mergeLabels, priorityScore, priorityBand, explainPriority, explainRisk,
  findDuplicates, prRiskScore, groupChangelog, buildReleaseNotes,
  contributorStats, weeklyCounts, ageBuckets, loadHeuristic,
  parseImportJson, normaliseIssue, normalisePr,
  escapeHtml, formatDate, ageInDays, debounce,
} from "./utils.js";
import { loadState, saveState, demoData, emptyState, importWorkspace, storageSizeKb, uid } from "./store.js";
import { barChart, columnChart } from "./charts.js";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

let { state } = loadState();
let currentView = "dashboard";

const VIEW_META = {
  dashboard: ["Dashboard", "Your repository workload at a glance."],
  issues: ["Issue Triage", "Auto-labels, priority scores and duplicate warnings."],
  prs: ["PR Review Queue", "Review in risk order, checklist per PR."],
  release: ["Release Checklist", "Grouped changelog and a ship-day checklist."],
  contributors: ["Contributors", "Who is building this project with you."],
  load: ["Maintainer Load", "Workload signals — honest heuristics, not diagnoses."],
  rules: ["Automation Rules", "Keyword → label rules for incoming issues."],
  settings: ["Settings & Data", "Repository settings, backup and demo data."],
};

function persist() { saveState(state); }
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 3400);
}
function hasDemo() {
  return state.issues.some((i) => i.demo) || state.prs.some((p) => p.demo) || state.rules.some((r) => r.demo);
}
function openIssues() { return state.issues.filter((i) => i.status !== "done"); }
function reviewPrs() { return state.prs.filter((p) => p.status === "open" || p.status === "changes"); }

/* ---------- Navigation ---------- */
function showView(view) {
  currentView = view;
  $$(".nav-item").forEach((b) => {
    const active = b.dataset.view === view;
    b.classList.toggle("is-active", active);
    if (active) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  $$(".view").forEach((s) => s.classList.toggle("is-active", s.id === `view-${view}`));
  const [title, sub] = VIEW_META[view];
  $("#view-title").textContent = title;
  $("#view-subtitle").textContent = sub;
  render();
}
$$(".nav-item").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));
document.addEventListener("click", (e) => {
  const goto = e.target.closest("[data-goto]");
  if (goto) showView(goto.dataset.goto);
});

/* ---------- Shared bits ---------- */
function scoreBadge(score, label) {
  const band = priorityBand(score);
  return `<span class="score score-${band}"><i aria-hidden="true"></i>${label} ${score}</span>`;
}
function labelChips(labels) {
  if (!labels.length) return `<span class="label-chip">unlabelled</span>`;
  return labels.map((l) => `<span class="label-chip ${escapeHtml(l)}">${escapeHtml(l)}</span>`).join("");
}
function download(filename, text, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { toast("Copy failed — select the text and copy manually."); }
}

/* ---------- Dashboard ---------- */
function renderDashboard() {
  const open = openIssues();
  const prs = reviewPrs();
  const dupes = findDuplicates(state.issues);
  $("#stat-open").textContent = open.length;
  $("#stat-open-detail").textContent = `${state.issues.filter((i) => i.status === "triage").length} still need triage.`;
  $("#stat-prs").textContent = prs.length;
  const highRisk = prs.filter((p) => prRiskScore(p) >= 70).length;
  $("#stat-prs-detail").textContent = highRisk ? `${highRisk} high-risk — review carefully.` : "No high-risk PRs waiting.";
  $("#stat-high").textContent = open.filter((i) => priorityScore(i) >= 70).length;
  $("#stat-dupes").textContent = dupes.length;

  $("#status-chart").innerHTML = barChart(
    ISSUE_STATUSES.map((s) => ({ label: s.label, count: state.issues.filter((i) => i.status === s.id).length })),
    { emptyText: "No issues yet. Add one or import JSON in Issue Triage." },
  );

  const attention = [
    ...open.map((i) => ({ kind: "Issue", id: i.id, title: i.title, score: priorityScore(i), view: "issues" })),
    ...prs.map((p) => ({ kind: "PR", id: p.id, title: p.title, score: prRiskScore(p), view: "prs" })),
  ].sort((a, b) => b.score - a.score).slice(0, 6);
  $("#attention-list").innerHTML = attention.length
    ? attention.map((a) => `<li><button type="button" data-attention="${a.view}">${escapeHtml(a.kind)}: ${escapeHtml(a.title)}</button>${scoreBadge(a.score, "")}</li>`).join("")
    : `<li class="muted">Nothing waiting. Enjoy the quiet — or import your backlog.</li>`;
  $$("#attention-list [data-attention]").forEach((b) => b.addEventListener("click", () => showView(b.dataset.attention)));

  $("#dash-week-chart").innerHTML = columnChart(weeklyCounts(state.issues, 8), { emptyText: "No issue history yet." });
}

/* ---------- Issue triage board ---------- */
function filteredIssues() {
  const q = $("#issue-search").value.trim().toLowerCase();
  const label = $("#issue-label-filter").value;
  const sort = $("#issue-sort").value;
  let list = state.issues.filter((i) => {
    const matchesQ = !q || `${i.title} ${i.author} ${i.labels.join(" ")}`.toLowerCase().includes(q);
    const matchesLabel = label === "all" || i.labels.includes(label);
    return matchesQ && matchesLabel;
  });
  const by = {
    priority: (a, b) => priorityScore(b) - priorityScore(a),
    newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    oldest: (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
    reactions: (a, b) => b.reactions - a.reactions,
  };
  return list.sort(by[sort] || by.priority);
}

function renderIssues() {
  const labels = [...new Set(state.issues.flatMap((i) => i.labels))].sort();
  const filter = $("#issue-label-filter");
  const current = filter.value;
  filter.innerHTML = `<option value="all">All labels</option>` + labels.map((l) => `<option>${escapeHtml(l)}</option>`).join("");
  filter.value = labels.includes(current) ? current : "all";

  const dupes = findDuplicates(state.issues);
  const dupeOf = new Map();
  for (const d of dupes) {
    const a = state.issues.find((i) => i.id === d.aId);
    const b = state.issues.find((i) => i.id === d.bId);
    if (a && b) {
      dupeOf.set(a.id, { other: b.title, sim: d.similarity });
      dupeOf.set(b.id, { other: a.title, sim: d.similarity });
    }
  }

  const list = filteredIssues();
  $("#issue-board").innerHTML = ISSUE_STATUSES.map((status, colIdx) => {
    const cards = list.filter((i) => i.status === status.id);
    const cardsHtml = cards.length ? cards.map((issue) => {
      const score = priorityScore(issue);
      const dupe = dupeOf.get(issue.id);
      return `<article class="card" data-issue-card="${issue.id}">
        <button type="button" class="card-title" data-edit-issue="${issue.id}">${escapeHtml(issue.title)}</button>
        <p class="card-meta">@${escapeHtml(issue.author)} · ${ageInDays(issue.createdAt)}d old · ${issue.reactions} reactions${issue.demo ? " · Demo" : ""}</p>
        <div class="chip-row">${labelChips(issue.labels)}</div>
        ${scoreBadge(score, "Priority")}
        <details class="why"><summary>Why this priority?</summary>
          <ul>${explainPriority(issue).factors.map((f) => `<li><span>${escapeHtml(f.label)}</span><strong>+${f.points}<span class="muted">/${f.max}</span></strong></li>`).join("")}</ul>
          <p class="muted small">Model: docs/METHOD.md — severity + waiting time + user demand + triage state.</p>
        </details>
        ${dupe ? `<p class="dupe-note">Possible duplicate (${Math.round(dupe.sim * 100)}% similar) of “${escapeHtml(dupe.other)}”</p>` : ""}
        <div class="card-actions">
          <button type="button" class="mini-btn" data-move-issue="${issue.id}" data-dir="-1" ${colIdx === 0 ? "disabled" : ""} aria-label="Move ${escapeHtml(issue.title)} to previous column">←</button>
          <button type="button" class="mini-btn" data-move-issue="${issue.id}" data-dir="1" ${colIdx === ISSUE_STATUSES.length - 1 ? "disabled" : ""} aria-label="Move ${escapeHtml(issue.title)} to next column">→</button>
        </div>
      </article>`;
    }).join("") : `<p class="col-empty">No issues here.</p>`;
    return `<section class="board-col" data-status-col="${status.id}" aria-label="${status.label}">
      <h2>${status.label} <span class="count">${cards.length}</span></h2>${cardsHtml}</section>`;
  }).join("");

  $$("[data-edit-issue]").forEach((b) => b.addEventListener("click", () => openIssueModal(b.dataset.editIssue)));
  $$("[data-move-issue]").forEach((b) => b.addEventListener("click", () => {
    const issue = state.issues.find((i) => i.id === b.dataset.moveIssue);
    const idx = ISSUE_STATUSES.findIndex((s) => s.id === issue.status);
    const next = ISSUE_STATUSES[idx + Number(b.dataset.dir)];
    if (next) { issue.status = next.id; persist(); render(); }
  }));
  // Tactile drag: cards lift, tilt with the hand, and snap into a column.
  $$("[data-issue-card]").forEach(attachCardDrag);
}
/* Pointer drag for triage cards — physical lift/tilt/shadow, snap on drop.
   Buttons (edit, move) and the "why" disclosure stay clickable; the
   arrow buttons remain the keyboard/no-mouse route. */
function attachCardDrag(card) {
  card.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (e.target.closest(".mini-btn, summary, a, input, select, textarea")) return;
    const startX = e.clientX, startY = e.clientY;
    const rect = card.getBoundingClientRect();
    const offX = startX - rect.left, offY = startY - rect.top;
    let ghost = null, slot = null, hoverCol = null, lastX = startX, tilt = 2.2;

    const activate = () => {
      ghost = card.cloneNode(true);
      ghost.classList.add("drag-ghost");
      ghost.style.width = `${rect.width}px`;
      ghost.style.left = `${rect.left}px`;
      ghost.style.top = `${rect.top}px`;
      document.body.appendChild(ghost);
      card.classList.add("is-drag-source");
      slot = document.createElement("div");
      slot.className = "drop-slot";
      slot.style.height = `${rect.height}px`;
      document.body.style.cursor = "grabbing";
    };
    const cleanup = () => {
      ghost?.remove(); slot?.remove();
      card.classList.remove("is-drag-source");
      $$(".board-col.drag-over").forEach((c) => c.classList.remove("drag-over"));
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKey);
    };
    const onMove = (ev) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
        activate();
      }
      ev.preventDefault();
      const velocity = ev.clientX - lastX; lastX = ev.clientX;
      tilt += (Math.max(-3.5, Math.min(5.5, 2.2 + velocity * 0.35)) - tilt) * 0.35;
      ghost.style.left = `${ev.clientX - offX}px`;
      ghost.style.top = `${ev.clientY - offY}px`;
      ghost.style.transform = `rotate(${tilt.toFixed(2)}deg) scale(1.02)`;
      const col = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-status-col]");
      if (col !== hoverCol) {
        hoverCol?.classList.remove("drag-over");
        hoverCol = col || null;
        hoverCol?.classList.add("drag-over");
      }
      if (hoverCol) {
        const siblings = [...hoverCol.querySelectorAll(".card:not(.is-drag-source)")];
        const before = siblings.find((c) => ev.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
        hoverCol.insertBefore(slot, before || null);
      } else slot.remove();
    };
    const onUp = () => {
      if (!ghost) { cleanup(); return; }
      // A real drag must not end as a click on the card title (edit).
      const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 50);
      const issue = state.issues.find((i) => i.id === card.dataset.issueCard);
      const target = hoverCol?.dataset.statusCol;
      cleanup();
      if (issue && target && target !== issue.status) {
        issue.status = target; persist(); render();
        toast(`Moved to ${ISSUE_STATUSES.find((s) => s.id === target).label}.`);
        document.querySelector(`[data-issue-card="${issue.id}"]`)?.classList.add("is-snapping");
      } else {
        card.classList.add("is-snapping");
        setTimeout(() => card.classList.remove("is-snapping"), 300);
      }
    };
    const onKey = (ev) => { if (ev.key === "Escape") cleanup(); };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKey);
  });
}
["issue-search"].forEach((id) => $(`#${id}`).addEventListener("input", debounce(renderIssues)));
["issue-label-filter", "issue-sort"].forEach((id) => $(`#${id}`).addEventListener("change", renderIssues));

/* Issue modal */
function openIssueModal(id = null) {
  const issue = id ? state.issues.find((i) => i.id === id) : null;
  $("#issue-modal-title").textContent = issue ? "Edit issue" : "New issue";
  $("#issue-id").value = issue?.id || "";
  $("#issue-title").value = issue?.title || "";
  $("#issue-body").value = issue?.body || "";
  $("#issue-author").value = issue?.author || "";
  $("#issue-severity").value = issue?.severity || "medium";
  $("#issue-reactions").value = issue?.reactions ?? 0;
  $("#issue-status").value = issue?.status || "triage";
  $("#issue-labels").value = (issue?.labels || []).join(", ");
  $("#issue-delete").hidden = !issue;
  updateIssueSuggestion();
  $("#issue-modal").hidden = false;
  $("#issue-title").focus();
}
function updateIssueSuggestion() {
  const suggested = mergeLabels(
    suggestLabels($("#issue-title").value, $("#issue-body").value),
    applyRules($("#issue-title").value, $("#issue-body").value, state.rules),
  );
  $("#issue-suggestion").textContent = suggested.length
    ? `Auto-label suggestion: ${suggested.join(", ")} (added on save)`
    : "No auto-label suggestion yet — try words like crash, feature, docs or how do I.";
}
["issue-title", "issue-body"].forEach((id) => $(`#${id}`).addEventListener("input", debounce(updateIssueSuggestion, 250)));
$("#new-issue-btn").addEventListener("click", () => openIssueModal());
$("#issue-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = $("#issue-id").value;
  const manual = $("#issue-labels").value.split(",").map((s) => s.trim()).filter(Boolean);
  const labels = mergeLabels(manual,
    suggestLabels($("#issue-title").value, $("#issue-body").value),
    applyRules($("#issue-title").value, $("#issue-body").value, state.rules));
  const data = {
    title: $("#issue-title").value.trim(),
    body: $("#issue-body").value.trim(),
    author: $("#issue-author").value.trim() || "unknown",
    severity: $("#issue-severity").value,
    reactions: Math.max(0, Number($("#issue-reactions").value) || 0),
    status: $("#issue-status").value,
    labels,
  };
  if (id) {
    Object.assign(state.issues.find((i) => i.id === id), data);
    toast("Issue updated.");
  } else {
    state.issues.unshift(normaliseIssue({ ...data, createdAt: new Date().toISOString() }, [], uid));
    toast("Issue added to triage.");
  }
  persist(); closeModals(); render();
});
$("#issue-delete").addEventListener("click", () => {
  if (!confirm("Delete this issue from MaintainerOS?")) return;
  state.issues = state.issues.filter((i) => i.id !== $("#issue-id").value);
  persist(); closeModals(); render(); toast("Issue deleted.");
});

/* Issue import */
$("#toggle-import-issues").addEventListener("click", () => { $("#import-issues-panel").hidden = !$("#import-issues-panel").hidden; });
$("#import-issues-sample").addEventListener("click", () => {
  $("#import-issues-text").value = JSON.stringify([
    { title: "Crash when opening settings on Android", body: "Blank screen then crash.", author: "priya", severity: "high", reactions: 3 },
    { title: "Feature: export notes to Markdown", body: "Would be nice for backups.", author: "tom", reactions: 8 },
  ], null, 2);
});
$("#import-issues-run").addEventListener("click", () => {
  try {
    const raw = parseImportJson($("#import-issues-text").value);
    const added = raw.map((r) => normaliseIssue(r, state.rules, uid));
    state.issues.unshift(...added);
    persist(); render();
    $("#import-issues-result").textContent = `Imported ${added.length} issue(s) with auto-labels applied.`;
    toast(`Imported ${added.length} issue(s).`);
  } catch (err) {
    $("#import-issues-result").textContent = err.message;
  }
});

/* ---------- PR queue ---------- */
function renderPrs() {
  const q = $("#pr-search").value.trim().toLowerCase();
  const status = $("#pr-status-filter").value;
  const sort = $("#pr-sort").value;
  let list = state.prs.filter((p) =>
    (!q || `${p.title} ${p.author}`.toLowerCase().includes(q)) &&
    (status === "all" || p.status === status));
  const by = {
    risk: (a, b) => prRiskScore(b) - prRiskScore(a),
    newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    smallest: (a, b) => a.linesChanged - b.linesChanged,
  };
  list = list.sort(by[sort] || by.risk);
  $("#pr-empty").hidden = list.length > 0;
  $("#pr-list").innerHTML = list.map((pr) => {
    const risk = prRiskScore(pr);
    const done = pr.checklist.filter(Boolean).length;
    return `<article class="pr-card">
      <div class="pr-head">
        <div>
          <h3><button type="button" data-edit-pr="${pr.id}">${escapeHtml(pr.title)}</button></h3>
          <p class="pr-meta">@${escapeHtml(pr.author)} · ${pr.filesChanged} files · ${pr.linesChanged} lines · tests: ${pr.tests} · ${ageInDays(pr.createdAt)}d old${pr.demo ? " · Demo" : ""}</p>
        </div>
        <label class="visually-hidden" for="pr-status-${pr.id}">Status for ${escapeHtml(pr.title)}</label>
        <select class="status-select" id="pr-status-${pr.id}" data-pr-status="${pr.id}">
          ${["open", "changes", "approved", "merged"].map((s) =>
            `<option value="${s}" ${pr.status === s ? "selected" : ""}>${{ open: "Open", changes: "Changes requested", approved: "Approved", merged: "Merged" }[s]}</option>`).join("")}
        </select>
      </div>
      <div class="risk-meter">
        ${scoreBadge(risk, "Risk")}
        <div class="progress-track" role="progressbar" aria-label="Risk score for ${escapeHtml(pr.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${risk}">
          <div class="progress-fill" style="width:${risk}%"></div>
        </div>
      </div>
      <details class="why"><summary>Why this risk score?</summary>
        <ul>${explainRisk(pr).factors.map((f) => `<li><span>${escapeHtml(f.label)} — ${escapeHtml(f.note)}</span><strong>+${f.points}<span class="muted">/${f.max}</span></strong></li>`).join("")}</ul>
      </details>
      <details class="review-checklist">
        <summary>Review checklist (${done}/${REVIEW_CHECKLIST.length})</summary>
        ${REVIEW_CHECKLIST.map((item, i) => `
          <label class="check-item">
            <input type="checkbox" data-pr-check="${pr.id}" data-index="${i}" ${pr.checklist[i] ? "checked" : ""}>
            <span>${escapeHtml(item)}</span>
          </label>`).join("")}
      </details>
    </article>`;
  }).join("");
  $$("[data-edit-pr]").forEach((b) => b.addEventListener("click", () => openPrModal(b.dataset.editPr)));
  $$("[data-pr-status]").forEach((sel) => sel.addEventListener("change", () => {
    state.prs.find((p) => p.id === sel.dataset.prStatus).status = sel.value;
    persist(); render(); toast("PR status updated.");
  }));
  $$("[data-pr-check]").forEach((box) => box.addEventListener("change", () => {
    const pr = state.prs.find((p) => p.id === box.dataset.prCheck);
    pr.checklist[Number(box.dataset.index)] = box.checked;
    persist(); renderPrs();
  }));
}
$("#pr-search").addEventListener("input", debounce(renderPrs));
["pr-status-filter", "pr-sort"].forEach((id) => $(`#${id}`).addEventListener("change", renderPrs));

function openPrModal(id = null) {
  const pr = id ? state.prs.find((p) => p.id === id) : null;
  $("#pr-modal-title").textContent = pr ? "Edit pull request" : "Add pull request";
  $("#pr-id").value = pr?.id || "";
  $("#pr-title").value = pr?.title || "";
  $("#pr-author").value = pr?.author || "";
  $("#pr-status").value = pr?.status || "open";
  $("#pr-files").value = pr?.filesChanged ?? 1;
  $("#pr-lines").value = pr?.linesChanged ?? 50;
  $("#pr-tests").value = pr?.tests || "passed";
  $("#pr-delete").hidden = !pr;
  $("#pr-modal").hidden = false;
  $("#pr-title").focus();
}
$("#new-pr-btn").addEventListener("click", () => openPrModal());
$("#pr-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = $("#pr-id").value;
  const data = {
    title: $("#pr-title").value.trim(),
    author: $("#pr-author").value.trim() || "unknown",
    status: $("#pr-status").value,
    filesChanged: Math.max(0, Number($("#pr-files").value) || 0),
    linesChanged: Math.max(0, Number($("#pr-lines").value) || 0),
    tests: $("#pr-tests").value,
  };
  if (id) { Object.assign(state.prs.find((p) => p.id === id), data); toast("PR updated."); }
  else { state.prs.unshift(normalisePr({ ...data, createdAt: new Date().toISOString() }, uid)); toast("PR added to the queue."); }
  persist(); closeModals(); render();
});
$("#pr-delete").addEventListener("click", () => {
  if (!confirm("Delete this PR from MaintainerOS?")) return;
  state.prs = state.prs.filter((p) => p.id !== $("#pr-id").value);
  persist(); closeModals(); render(); toast("PR deleted.");
});
$("#toggle-import-prs").addEventListener("click", () => { $("#import-prs-panel").hidden = !$("#import-prs-panel").hidden; });
$("#import-prs-sample").addEventListener("click", () => {
  $("#import-prs-text").value = JSON.stringify([
    { title: "Fix login redirect loop", author: "priya", filesChanged: 2, linesChanged: 64, testsPassed: true },
    { title: "Add plugin system", author: "tom", filesChanged: 31, linesChanged: 3200, tests: "none" },
  ], null, 2);
});
$("#import-prs-run").addEventListener("click", () => {
  try {
    const raw = parseImportJson($("#import-prs-text").value);
    const added = raw.map((r) => normalisePr(r, uid));
    state.prs.unshift(...added);
    persist(); render();
    $("#import-prs-result").textContent = `Imported ${added.length} PR(s), sorted by risk.`;
    toast(`Imported ${added.length} PR(s).`);
  } catch (err) {
    $("#import-prs-result").textContent = err.message;
  }
});

/* ---------- Release ---------- */
function renderRelease() {
  const rel = state.release;
  if (rel.version) $("#release-version").value = rel.version;
  if (rel.name) $("#release-name").value = rel.name;
  if (rel.date) $("#release-date").value = rel.date;
  const checklist = rel.checklist.length ? rel.checklist : RELEASE_CHECKLIST.map(() => false);
  const done = checklist.filter(Boolean).length;
  const pct = Math.round((done / RELEASE_CHECKLIST.length) * 100);
  $("#release-bar").style.width = `${pct}%`;
  $("#release-bar-wrap").setAttribute("aria-valuenow", pct);
  $("#release-progress-note").textContent = rel.version
    ? `${rel.version}: ${done} of ${RELEASE_CHECKLIST.length} steps done (${pct}%).`
    : "Generate a release to start the checklist.";
  $("#release-checklist").innerHTML = RELEASE_CHECKLIST.map((item, i) => `
    <li><label class="check-item">
      <input type="checkbox" data-release-check="${i}" ${checklist[i] ? "checked" : ""}>
      <span>${escapeHtml(item)}</span></label></li>`).join("");
  $$("[data-release-check]").forEach((box) => box.addEventListener("change", () => {
    if (!state.release.checklist.length) state.release.checklist = RELEASE_CHECKLIST.map(() => false);
    state.release.checklist[Number(box.dataset.releaseCheck)] = box.checked;
    persist(); renderRelease();
  }));
}
$("#release-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const version = $("#release-version").value.trim();
  state.release = {
    version: version.startsWith("v") ? version : `v${version}`,
    name: $("#release-name").value.trim(),
    date: $("#release-date").value,
    checklist: state.release.checklist.length ? state.release.checklist : RELEASE_CHECKLIST.map(() => false),
  };
  const groups = groupChangelog(state.prs, state.issues);
  $("#release-output").value = buildReleaseNotes({
    version: state.release.version,
    name: state.release.name,
    date: state.release.date ? formatDate(state.release.date) : "",
    repo: state.settings.repo,
    groups,
  });
  persist(); renderRelease();
  toast("Release checklist and notes generated.");
});
$("#copy-release-btn").addEventListener("click", () => copyText($("#release-output").value, "Release notes copied."));
$("#download-release-btn").addEventListener("click", () => {
  const v = state.release.version || "release";
  download(`${v}-notes.md`, $("#release-output").value, "text/markdown");
  toast("Release notes downloaded.");
});

/* ---------- Contributors ---------- */
function renderContributors() {
  const stats = contributorStats(state.issues, state.prs);
  const sort = $("#con-sort").value;
  const sorted = [...stats].sort((a, b) => b[sort] - a[sort] || a.name.localeCompare(b.name));
  $("#con-count").textContent = stats.length;
  $("#con-top").textContent = stats[0]?.name || "—";
  $("#con-top-detail").textContent = stats[0] ? `${stats[0].total} contributions in this workspace.` : "Import data to see activity.";
  $("#con-new").textContent = stats.filter((c) => c.total === 1).length;
  $("#con-empty").hidden = stats.length > 0;
  $("#con-chart").innerHTML = barChart(
    sorted.slice(0, 8).map((c) => ({ label: `@${c.name}`, count: c.total })),
    { emptyText: "No contributor activity yet." },
  );
  $("#con-body").innerHTML = sorted.map((c, i) => `<tr>
    <td>${i + 1}</td><td>@${escapeHtml(c.name)}</td><td>${c.issues}</td>
    <td>${c.prs}</td><td>${c.merged}</td><td><strong>${c.total}</strong></td></tr>`).join("");
}
$("#con-sort").addEventListener("change", renderContributors);

/* ---------- Load analytics ---------- */
function renderLoad() {
  const open = [...openIssues(), ...reviewPrs()];
  const oldest = open.reduce((max, i) => Math.max(max, ageInDays(i.createdAt)), 0);
  const weeks = weeklyCounts(state.issues, 8);
  const load = loadHeuristic({
    openCount: open.length,
    capacity: state.settings.capacity,
    oldestDays: oldest,
    inflowThisWeek: weeks[weeks.length - 1]?.count || 0,
    inflowLastWeek: weeks[weeks.length - 2]?.count || 0,
  });
  $("#load-open").textContent = open.length;
  $("#load-oldest").textContent = oldest;
  const oldestItem = open.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))[0];
  $("#load-oldest-detail").textContent = oldestItem ? `“${oldestItem.title}”` : "Nothing open.";
  $("#load-signal").textContent = { ok: "Manageable", busy: "Busy", overloaded: "Overloaded" }[load.level];
  const warn = $("#load-warning");
  warn.hidden = load.level === "ok";
  $("#load-warning-text").textContent =
    `Load score ${load.score}/100. ${load.reasons.join(" ") || "Several signals are elevated."}`;
  $("#load-week-chart").innerHTML = columnChart(weeks, { emptyText: "No issue history yet." });
  $("#load-age-chart").innerHTML = barChart(ageBuckets(open), { emptyText: "Nothing open — inbox zero." });
  const triage = state.issues.filter((i) => i.status === "triage").length;
  const unlabelled = openIssues().filter((i) => !i.labels.length).length;
  const stale = open.filter((i) => ageInDays(i.createdAt) >= 14).length;
  $("#load-response").innerHTML = barChart([
    { label: "Awaiting triage", count: triage },
    { label: "Unlabelled open issues", count: unlabelled },
    { label: "Stale (14+ days)", count: stale },
    { label: "PRs awaiting review", count: reviewPrs().length },
  ], { emptyText: "No response load right now." });
}

/* ---------- Rules ---------- */
function renderRules() {
  $("#rule-empty").hidden = state.rules.length > 0;
  $("#rule-list").innerHTML = state.rules.map((r) => `<li>
    <span>If text contains <code>${escapeHtml(r.keyword)}</code> → add <span class="label-chip ${escapeHtml(r.label)}">${escapeHtml(r.label)}</span>${r.demo ? ` <span class="muted small">Demo</span>` : ""}</span>
    <button type="button" class="mini-btn" data-delete-rule="${r.id}" aria-label="Delete rule ${escapeHtml(r.keyword)}">Delete</button>
  </li>`).join("");
  $$("[data-delete-rule]").forEach((b) => b.addEventListener("click", () => {
    state.rules = state.rules.filter((r) => r.id !== b.dataset.deleteRule);
    persist(); render(); toast("Rule deleted.");
  }));
}
$("#rule-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const keyword = $("#rule-keyword").value.trim();
  const label = $("#rule-label").value.trim().toLowerCase();
  if (state.rules.some((r) => r.keyword.toLowerCase() === keyword.toLowerCase() && r.label === label)) {
    toast("That rule already exists.");
    return;
  }
  state.rules.push({ id: uid(), keyword, label, demo: false });
  e.target.reset();
  persist(); render(); toast("Rule added.");
});
$("#rule-test-run").addEventListener("click", () => {
  const title = $("#rule-test-title").value;
  const body = $("#rule-test-body").value;
  const auto = suggestLabels(title, body);
  const ruled = applyRules(title, body, state.rules);
  const all = mergeLabels(auto, ruled);
  $("#rule-test-result").innerHTML = all.length
    ? `<p style="margin:.2rem 0">Labels that would be applied: ${labelChips(all)}</p>
       <p class="muted small" style="margin:.2rem 0">From auto-labeller: ${auto.join(", ") || "none"} · From your rules: ${ruled.join(", ") || "none"}</p>`
    : `<p style="margin:.2rem 0">No labels would be applied. Try adding a rule for a keyword in this text.</p>`;
});
$("#rules-apply-all").addEventListener("click", () => {
  let changed = 0;
  for (const issue of state.issues) {
    const before = issue.labels.length;
    issue.labels = mergeLabels(issue.labels, suggestLabels(issue.title, issue.body),
      applyRules(issue.title, issue.body, state.rules));
    if (issue.labels.length > before) changed += 1;
  }
  persist(); render();
  toast(changed ? `Labels updated on ${changed} issue(s).` : "No new labels to apply.");
});

/* ---------- Settings ---------- */
function renderSettings() {
  $("#set-repo").value = state.settings.repo;
  $("#set-maintainer").value = state.settings.maintainer;
  $("#set-capacity").value = state.settings.capacity;
  $("#brand-repo").textContent = state.settings.repo || "Open-source command centre";
  $("#storage-info").textContent =
    `${state.issues.length} issues · ${state.prs.length} PRs · ${state.rules.length} rules · about ${storageSizeKb()} KB in localStorage.`;
}
$("#settings-form").addEventListener("submit", (e) => {
  e.preventDefault();
  state.settings = {
    repo: $("#set-repo").value.trim(),
    maintainer: $("#set-maintainer").value.trim(),
    capacity: Math.max(1, Number($("#set-capacity").value) || 25),
  };
  persist(); render(); toast("Settings saved.");
});
$("#export-btn").addEventListener("click", () => {
  download("maintainer-os-workspace.json", JSON.stringify(state, null, 2));
  toast("Workspace exported.");
});
$("#import-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    state = importWorkspace(JSON.parse(await file.text()));
    persist(); render(); toast("Workspace imported.");
  } catch (err) {
    toast(`Import failed: ${err.message}`);
  }
  e.target.value = "";
});
$("#load-demo-btn").addEventListener("click", () => {
  const demo = demoData();
  state.issues.push(...demo.issues);
  state.prs.push(...demo.prs);
  state.rules.push(...demo.rules);
  persist(); render(); toast("Demo data added (marked Demo).");
});
function clearDemo() {
  state.issues = state.issues.filter((i) => !i.demo);
  state.prs = state.prs.filter((p) => !p.demo);
  state.rules = state.rules.filter((r) => !r.demo);
  persist(); render(); toast("Demo data deleted. Your data is untouched.");
}
$("#clear-demo-btn").addEventListener("click", clearDemo);
$("#reset-btn").addEventListener("click", () => {
  if (!confirm("Reset everything? Export a backup first if you need this data.")) return;
  state = emptyState();
  persist(); render(); toast("Workspace reset.");
});

/* ---------- Global search (debounced) ---------- */
const runGlobalSearch = debounce(() => {
  const q = $("#global-search").value.trim().toLowerCase();
  const box = $("#search-results");
  if (q.length < 2) { box.hidden = true; return; }
  const hits = [
    ...state.issues.filter((i) => `${i.title} ${i.author}`.toLowerCase().includes(q))
      .map((i) => ({ kind: "Issue", title: i.title, view: "issues" })),
    ...state.prs.filter((p) => `${p.title} ${p.author}`.toLowerCase().includes(q))
      .map((p) => ({ kind: "PR", title: p.title, view: "prs" })),
  ].slice(0, 8);
  box.innerHTML = hits.length
    ? hits.map((h) => `<button type="button" data-search-view="${h.view}"><span>${escapeHtml(h.title)}</span><span class="kind">${h.kind}</span></button>`).join("")
    : `<button type="button" disabled>No matches</button>`;
  box.hidden = false;
  $$("#search-results [data-search-view]").forEach((b) => b.addEventListener("click", () => {
    box.hidden = true;
    showView(b.dataset.searchView);
  }));
}, 180);
$("#global-search").addEventListener("input", runGlobalSearch);
document.addEventListener("click", (e) => {
  if (!e.target.closest(".global-search")) $("#search-results").hidden = true;
});

/* ---------- Modals & keyboard ---------- */
function closeModals() { $$(".modal-backdrop").forEach((m) => { m.hidden = true; }); }
$$("[data-close-modal]").forEach((b) => b.addEventListener("click", closeModals));
$$(".modal-backdrop").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m) closeModals(); }));
document.addEventListener("keydown", (e) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
  if (e.key === "Escape") { closeModals(); $("#search-results").hidden = true; return; }
  if (typing) return;
  if (e.key === "/") { e.preventDefault(); $("#global-search").focus(); }
  else if (e.key.toLowerCase() === "n") { e.preventDefault(); openIssueModal(); }
  else if (/^[1-8]$/.test(e.key)) {
    showView(Object.keys(VIEW_META)[Number(e.key) - 1]);
  }
});

/* ---------- Render root ---------- */
function render() {
  $("#demo-banner").hidden = !hasDemo();
  renderDashboard();
  renderIssues();
  renderPrs();
  renderRelease();
  renderContributors();
  renderLoad();
  renderRules();
  renderSettings();
}
persist();
render();

/* ---------- Presentation: marquee, parallax, magnetic, reveal ----------
   Pure decoration. No app state is touched here. */
(function presentation() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const track = $("#marquee-track");
  if (track) {
    const words = ["Triage", "Review by risk", "Ship releases", "Welcome contributors", "Watch your load", "Stay local-first"];
    const half = words.map((w, i) => `<span class="${i % 2 ? "solid" : ""}">${w} ✦</span>`).join("");
    track.innerHTML = half + half;
  }

  // Buttons that switch a module also glide to the console.
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-scroll]");
    if (el) document.querySelector(el.dataset.scroll)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  });

  const visual = $("#hero-visual");
  if (visual && !reduced && matchMedia("(pointer:fine)").matches) {
    visual.addEventListener("pointermove", (e) => {
      const r = visual.getBoundingClientRect();
      visual.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      visual.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
    visual.addEventListener("pointerleave", () => {
      visual.style.setProperty("--px", 0);
      visual.style.setProperty("--py", 0);
    });
  }

  if (!reduced && matchMedia("(pointer:fine)").matches) {
    $$(".magnetic").forEach((btn) => {
      btn.addEventListener("pointermove", (e) => {
        const r = btn.getBoundingClientRect();
        btn.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.28 - 2}px)`;
      });
      btn.addEventListener("pointerleave", () => { btn.style.transform = ""; });
    });
  }

  const revealEls = $$(".reveal, .stat, .panel, .show-card");
  if (reduced || !("IntersectionObserver" in window)) {
    revealEls.forEach((el) => el.classList.add("in"));
  } else {
    revealEls.forEach((el) => { if (!el.classList.contains("reveal")) el.classList.add("reveal"); });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { threshold: 0.08 });
    revealEls.forEach((el) => io.observe(el));
  }
})();
