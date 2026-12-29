// Deadline reminders: decides when to post, and writes the checklist text.
// Pure functions (no network), so they can be tested.

import { CHIP_LABELS } from '../../js/model/chips.js';

const HOUR = 3600 * 1000;

export const REMINDER = {
  firstHoursBefore: 26,   // first reminder about a day before the deadline
  finalHoursBefore: 3,    // a final check this close to the deadline
  minHoursBetweenUpdates: 2, // don't post "advice changed" more often than this
};

const MARKER = /<!-- fpl-helper (\{.*?\}) -->/;

export function marker(obj) {
  return `<!-- fpl-helper ${JSON.stringify(obj)} -->`;
}

export function readMarker(text) {
  const m = MARKER.exec(text || '');
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

/**
 * @param {object} p
 * @param {Date}   p.now
 * @param {string} p.deadline
 * @param {object|null} p.issue  { posts: [{ kind, fp, at }] } for this gameweek, or null
 * @param {string} p.fingerprint current advice fingerprint
 * @returns {'create'|'update'|'final'|'none'}
 */
export function decideReminder({ now, deadline, issue, fingerprint }) {
  const hoursLeft = (new Date(deadline) - now) / HOUR;
  if (hoursLeft <= 0) return 'none';
  if (!issue) return hoursLeft <= REMINDER.firstHoursBefore ? 'create' : 'none';
  const posts = issue.posts || [];
  const last = posts[posts.length - 1];
  const changed = last && last.fp !== fingerprint;
  if (hoursLeft <= REMINDER.finalHoursBefore && !posts.some((p) => p.kind === 'final')) return 'final';
  const sinceLast = last ? (now - new Date(last.at)) / HOUR : Infinity;
  if (changed && sinceLast >= REMINDER.minHoursBetweenUpdates) return 'update';
  return 'none';
}

const ukTime = (iso) => new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
}).format(new Date(iso));
const money = (t) => `£${(t / 10).toFixed(1)}m`;
const s = (n) => (n === 1 ? '' : 's');
const list = (xs) => xs.map((p) => `${p.name} (${p.team})`).join(', ');

const CHIP_DO = {
  freehit: (a) => `Pick the 15 players below for this gameweek only. **Don't make normal transfers**: your own team comes back afterwards, with your ${a.now.ftBefore} free transfer${s(a.now.ftBefore)} saved.`,
  wildcard: () => 'Change your team to the 15 players below. The transfers are free and permanent.',
  bboost: () => 'Your four bench players score points too.',
  '3xc': () => 'Your captain scores triple points.',
};

/** Markdown checklist for a GitHub issue or comment. */
export function formatAdvice(a, { siteUrl = '', mention = '', updatedAt = null, heading = '' } = {}) {
  const L = [];
  const w = a.now;
  const wholeTeam = w.chip === 'freehit' || w.chip === 'wildcard';
  if (heading) L.push(heading, '');
  L.push(`${mention ? `@${mention} here's your GW${a.gw} plan. ` : ''}Deadline: **${ukTime(a.deadline)}** (UK time).`, '');

  L.push('### What to do');
  if (w.chip) L.push(`- [ ] **Play your ${CHIP_LABELS[w.chip]}.** ${CHIP_DO[w.chip](a)}`);
  if (!wholeTeam) {
    if (w.moves.length) for (const m of w.moves) L.push(`- [ ] Sell **${m.out.name}**, buy **${m.in.name}** (${m.in.team}, ${money(m.in.price)})`);
    else L.push(`- [ ] **No transfers.** Save your free transfer${s(a.ft)}.`);
    if (w.hits) L.push(`  - This includes a −${w.hitCost} points hit.`);
  }
  L.push(`- [ ] Captain **${w.captain.name}**, vice-captain **${w.vice.name}**`, '');

  L.push(`### Your team (${w.formation}, ${w.xp.toFixed(0)} points expected)`);
  for (const [pos, label] of [['GKP', 'Goalkeeper'], ['DEF', 'Defenders'], ['MID', 'Midfielders'], ['FWD', 'Forwards']]) {
    L.push(`- **${label}:** ${list(w.starters.filter((p) => p.position === pos))}`);
  }
  L.push(`- **Bench, in order:** ${list(w.bench)}`, '');

  if (a.flagged.length) {
    L.push('### Check before the deadline');
    for (const f of a.flagged) L.push(`- **${f.name}**: ${f.news}`);
    L.push('');
  }
  if (a.ahead.length) {
    L.push('### Next weeks (will change with news)');
    for (const x of a.ahead) {
      const what = x.chip === 'freehit' ? 'Free Hit' : [x.chip && CHIP_LABELS[x.chip], x.moves.map((m) => `${m.out.name} → ${m.in.name}`).join(', ') || (x.chip ? '' : 'save the transfer')].filter(Boolean).join(': ');
      L.push(`- GW${x.gw}: ${what}`);
    }
    L.push('');
  }
  const notes = [];
  if (updatedAt) notes.push(`Data updated ${ukTime(updatedAt)}.`);
  notes.push(`Based on an estimated ${a.ft} free transfer${s(a.ft)} and ${money(a.bank)} in the bank. If you've already made changes, enter them on the site for an updated plan.`);
  if (siteUrl) notes.push(siteUrl);
  L.push(`_${notes.join(' ')}_`);
  return L.join('\n');
}
