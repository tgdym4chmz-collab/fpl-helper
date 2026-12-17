// Small, dependency-free line charts (SVG), with a hover/tap readout.
// Used for "Your season": points each gameweek and overall rank.

import { esc } from '../format.js';

const VB_W = 340; // the chart is drawn in a 340-wide box and scaled to fit the screen
const M = { l: 40, r: 46, t: 10, b: 22 };
const charts = new Map(); // id → data for the hover readout

function niceLinearTicks(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

function logTicks(min, max) {
  const out = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e;
      if (v >= min && v <= max) out.push(v);
    }
  }
  if (out.length > 5) return out.filter((v) => /^1/.test(String(v)));
  if (out.length >= 3) return out;
  // Less than one power of ten in range (e.g. 300k–1m): use finer steps.
  const fine = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8]) {
      const v = m * 10 ** e;
      if (v >= min && v <= max) fine.push(v);
    }
  }
  const step = Math.max(1, Math.ceil(fine.length / 4));
  return fine.filter((_, i) => i % step === 0);
}

export const compactNumber = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}m` : v >= 1e3 ? `${+(v / 1e3).toFixed(0)}k` : `${Math.round(v)}`);

/**
 * @param {object} o
 * @param {string} o.id
 * @param {number[]} o.xs                gameweeks
 * @param {Array<{name, values, cls, dashed}>} o.series
 * @param {boolean} o.invert              true = smaller is better, drawn at the top (ranks)
 * @param {boolean} o.log                 log scale (ranks)
 * @param {Function} o.fmt                value → text
 * @param {string} o.label                accessible description
 */
export function lineChart({ id, xs, series, invert = false, log = false, fmt = (v) => String(v), label = '', height = 170 }) {
  if (xs.length < 2) return '';
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (!log) { lo = Math.min(0, lo); hi = hi * 1.08; }
  else { lo /= 1.3; hi *= 1.3; }
  const ticks = log ? logTicks(lo, hi) : niceLinearTicks(lo, hi);
  if (!log) hi = Math.max(hi, ticks[ticks.length - 1]);
  const H = height;
  const xAt = (i) => M.l + (i / (xs.length - 1)) * (VB_W - M.l - M.r);
  const t = (v) => (log ? Math.log10(v) : v);
  const frac = (v) => (t(v) - t(lo)) / (t(hi) - t(lo));
  const yAt = (v) => (invert ? M.t + frac(v) * (H - M.t - M.b) : H - M.b - frac(v) * (H - M.t - M.b));

  const grid = ticks.map((v) => `<line class="ch-grid" x1="${M.l}" x2="${VB_W - M.r}" y1="${yAt(v)}" y2="${yAt(v)}"/>
    <text class="ch-axis" x="${M.l - 4}" y="${yAt(v) + 3}" text-anchor="end">${esc(fmt(v))}</text>`).join('');
  const every = Math.ceil(xs.length / 7);
  const xlabels = xs.map((x, i) => (i % every === 0 || i === xs.length - 1
    ? `<text class="ch-axis" x="${xAt(i)}" y="${H - 6}" text-anchor="middle">${x}</text>` : '')).join('');

  const lines = series.map((s) => {
    const pts = s.values.map((v, i) => (v == null ? null : `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)).filter(Boolean);
    const lastI = s.values.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).pop();
    const lastV = s.values[lastI];
    return { s, lastY: yAt(lastV), lastX: xAt(lastI), lastV, path: `<polyline class="ch-line ${s.cls} ${s.dashed ? 'dashed' : ''}" points="${pts.join(' ')}"/>` };
  });
  // End labels: names at the end of each line, nudged apart if they'd overlap.
  const ends = lines.slice().sort((a, b) => a.lastY - b.lastY);
  for (let i = 1; i < ends.length; i++) if (ends[i].lastY - ends[i - 1].lastY < 12) ends[i].lastY = ends[i - 1].lastY + 12;
  const endLabels = series.length > 1
    ? ends.map((l) => `<text class="ch-end" x="${l.lastX + 5}" y="${l.lastY + 3}">${esc(l.s.name)}</text>`).join('')
    : `<text class="ch-end" x="${lines[0].lastX + 5}" y="${lines[0].lastY + 3}">${esc(fmt(lines[0].lastV))}</text>`;
  const dots = lines.map((l) => `<circle class="ch-dot ${l.s.cls}" cx="${l.lastX}" cy="${yAt(l.lastV)}" r="4"/>`).join('');

  charts.set(id, { xs, series, fmt, xAt, yAt, H });
  const legend = series.length > 1
    ? `<div class="ch-legend">${series.map((s) => `<span><i class="ch-key ${s.cls} ${s.dashed ? 'dashed' : ''}"></i>${esc(s.name)}</span>`).join('')}</div>`
    : '';
  return `<div class="chart" data-chart="${esc(id)}">
      ${legend}
      <div class="ch-box">
        <svg viewBox="0 0 ${VB_W} ${H}" role="img" aria-label="${esc(label)}">
          ${grid}${xlabels}
          ${lines.map((l) => l.path).join('')}${dots}${endLabels}
          <line class="ch-cross" x1="0" x2="0" y1="${M.t}" y2="${H - M.b}" visibility="hidden"/>
          <rect class="ch-hit" x="${M.l - 6}" y="0" width="${VB_W - M.l - M.r + 12}" height="${H}" tabindex="0"/>
        </svg>
        <div class="ch-tip" hidden></div>
      </div>
    </div>`;
}

/** Hover / tap / arrow-key readout for every chart inside root. */
export function bindCharts(root) {
  root.querySelectorAll('.chart').forEach((el) => {
    const c = charts.get(el.dataset.chart);
    if (!c) return;
    const svg = el.querySelector('svg');
    const cross = el.querySelector('.ch-cross');
    const tip = el.querySelector('.ch-tip');
    const hit = el.querySelector('.ch-hit');
    let idx = c.xs.length - 1;
    const show = (i) => {
      idx = Math.max(0, Math.min(c.xs.length - 1, i));
      const x = c.xAt(idx);
      cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
      tip.replaceChildren();
      const head = document.createElement('div');
      head.className = 'ch-tip-h';
      head.textContent = `GW${c.xs[idx]}`;
      tip.append(head);
      for (const s of c.series) {
        const row = document.createElement('div');
        const key = document.createElement('i');
        key.className = `ch-key ${s.cls} ${s.dashed ? 'dashed' : ''}`;
        const val = document.createElement('b');
        val.textContent = s.values[idx] == null ? '–' : c.fmt(s.values[idx]);
        const name = document.createElement('span');
        name.textContent = ` ${s.name}`;
        row.append(key, val, name);
        tip.append(row);
      }
      tip.hidden = false;
      const box = svg.getBoundingClientRect();
      const px = (x / 340) * box.width;
      tip.style.left = `${Math.min(Math.max(px - 50, 0), box.width - 110)}px`;
    };
    const fromEvent = (e) => {
      const box = svg.getBoundingClientRect();
      const vx = ((e.clientX - box.left) / box.width) * 340;
      let best = 0;
      c.xs.forEach((_, i) => { if (Math.abs(c.xAt(i) - vx) < Math.abs(c.xAt(best) - vx)) best = i; });
      show(best);
    };
    hit.addEventListener('pointermove', fromEvent);
    hit.addEventListener('pointerdown', fromEvent);
    hit.addEventListener('focus', () => show(idx));
    hit.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { show(idx - 1); e.preventDefault(); }
      if (e.key === 'ArrowRight') { show(idx + 1); e.preventDefault(); }
    });
    const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    hit.addEventListener('pointerleave', hide);
    hit.addEventListener('blur', hide);
  });
}
