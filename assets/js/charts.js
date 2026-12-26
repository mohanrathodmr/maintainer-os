/**
 * MaintainerOS — tiny SVG bar charts. No CDN, no chart library.
 */
import { escapeHtml } from "./utils.js";

/**
 * Horizontal bar chart.
 * data: [{label, count}] — returns an SVG string, or an empty-state note.
 */
export function barChart(data, { emptyText = "No data yet.", altEvery = false } = {}) {
  const rows = data.filter((d) => d && typeof d.count === "number");
  if (!rows.length || rows.every((d) => d.count === 0)) {
    return `<p class="muted small">${escapeHtml(emptyText)}</p>`;
  }
  const max = Math.max(...rows.map((d) => d.count), 1);
  const rowH = 34;
  const height = rows.length * rowH + 8;
  const labelW = 150;
  const barMaxW = 300;
  const parts = rows.map((d, i) => {
    const y = i * rowH + 6;
    const w = Math.max(3, Math.round((d.count / max) * barMaxW));
    const cls = altEvery && i % 2 === 1 ? "chart-bar alt" : "chart-bar";
    return `
      <text class="chart-label" x="0" y="${y + 15}">${escapeHtml(truncate(d.label, 22))}</text>
      <rect class="chart-track" x="${labelW}" y="${y}" width="${barMaxW}" height="18"></rect>
      <rect class="${cls}" x="${labelW}" y="${y}" width="${w}" height="18"></rect>
      <text class="chart-value" x="${labelW + barMaxW + 10}" y="${y + 14}">${d.count}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 520 ${height}" role="presentation">${parts.join("")}</svg>`;
}

/** Vertical column chart for weekly counts. data: [{label, count}] */
export function columnChart(data, { emptyText = "No data yet." } = {}) {
  if (!data.length || data.every((d) => d.count === 0)) {
    return `<p class="muted small">${escapeHtml(emptyText)}</p>`;
  }
  const max = Math.max(...data.map((d) => d.count), 1);
  const width = 520;
  const height = 190;
  const base = 155;
  const slot = width / data.length;
  const barW = Math.min(44, slot - 14);
  const parts = data.map((d, i) => {
    const h = Math.max(3, Math.round((d.count / max) * 120));
    const x = Math.round(i * slot + (slot - barW) / 2);
    return `
      <rect class="${i === data.length - 1 ? "chart-bar" : "chart-bar alt"}" x="${x}" y="${base - h}" width="${barW}" height="${h}"></rect>
      <text class="chart-value" x="${x + barW / 2}" y="${base - h - 7}" text-anchor="middle">${d.count}</text>
      <text class="chart-label" x="${x + barW / 2}" y="${base + 20}" text-anchor="middle">${escapeHtml(d.label)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="presentation">
    <line x1="0" y1="${base}" x2="${width}" y2="${base}" stroke="#3d392c" stroke-width="1.4"></line>${parts.join("")}</svg>`;
}

function truncate(text, max) {
  const s = String(text);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
