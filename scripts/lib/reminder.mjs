// Deadline reminders: decides when to post, and writes the checklist text.
// Pure functions (no network), so they can be tested.

import { describeStep } from '../../js/model/plan.js';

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
const plus = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`;

/** Markdown checklist for a GitHub issue or comment. */

export function formatAdvice(a, { events = [], siteUrl = '', mention = '', updatedAt = null, heading = '' } = {}) {
  const L = [];
  if (heading) L.push(heading, '');
  if (mention) L.push(`@${mention} here's your GW${a.gw} plan. Deadline: **${ukTime(a.deadline)}** (UK time).`, '');
  else L.push(`Deadline: **${ukTime(a.deadline)}** (UK time).`, '');

  // Chips that expire soon go first.
  for (const c of a.chips.filter((c) => !c.hold && c.stop < 38 && c.stop - a.gw <= 4)) {
    const ev = events.find((e) => e.id === c.stop);
    L.push(`> ⏳ **${c.label}** must be played by the **GW${c.stop}** deadline${ev ? ` (${ukTime(ev.deadline_time)})` : ''} or it's lost.`, '');
  }

  // 1. Transfers
  L.push(`### 1. Transfers`, `_Estimated ${a.ft} free transfer${a.ft === 1 ? '' : 's'}, ${money(a.bank)} in the bank._`, '');
  if (a.transfers.n === 0) {
    L.push(`**Roll your transfer${a.ft === 1 ? '' : 's'}.** No move gains enough to beat saving it.${a.transfers.bestAlternative ? ` (Best move was ${a.transfers.bestAlternative}.)` : ''}`);
  } else {
    for (const m of a.transfers.moves) L.push(`- Sell **${m.outName}**, buy **${m.inName}** (${m.inTeam ? `${m.inTeam}, ` : ''}${money(m.price)})`);
    L.push('', `Expected gain: **${plus(a.transfers.gain1)}** next gameweek, ${plus(a.transfers.gain3)} over 3, ${plus(a.transfers.gain6)} over 6. ${a.transfers.hits ? `Includes a **−${a.transfers.hitCost}** hit.` : 'No points hit.'}`);
  }
  L.push('');

  // 2. Lineup
  const byPos = (pos) => a.lineup.starters.filter((p) => p.position === pos).map((p) => p.name).join(', ');
  L.push(`### 2. Lineup${a.transfers.n ? ' (after those transfers)' : ''}`,
    `- **Formation:** ${a.lineup.formation}, projected ${a.lineup.projected.toFixed(1)} pts`,
    `- **GK:** ${byPos('GKP')}`,
    `- **DEF:** ${byPos('DEF')}`,
    `- **MID:** ${byPos('MID')}`,
    `- **FWD:** ${byPos('FWD')}`,
    `- **Bench order:** ${a.lineup.bench.map((p, i) => `${i === 0 ? 'GK' : i}. ${p.name}`).join(', ')}`,
    `- **Captain:** ${a.lineup.captain.name} (${a.lineup.captain.xp.toFixed(1)} pts) · **Vice:** ${a.lineup.vice.name}`,
    '');

  // 3. Chips
  L.push('### 3. Chips');
  const now = a.chips.find((c) => c.gw === a.gw);
  if (now) L.push(`**Play your ${now.label} this week** (+${now.value.toFixed(1)} pts expected).`);
  else L.push('No chip this week.');
  const later = a.chips.filter((c) => c.gw && c.gw !== a.gw).map((c) => `${c.label} → GW${c.gw}`);
  const held = a.chips.filter((c) => c.hold).map((c) => c.label);
  if (later.length) L.push(`- Planned: ${later.join(', ')}`);
  if (held.length) L.push(`- Holding for double or blank gameweeks: ${held.join(', ')}`);
  L.push('');

  // Looking ahead
  if (a.ahead?.length) {
    L.push('### Looking ahead (provisional)');
    for (const st of a.ahead) L.push(`- GW${st.gw}: ${describeStep(st)}`);
    L.push('_Re-worked out every time the data updates, so later weeks will change with injuries and form._');
    L.push('');
  }

  // Warnings
  if (a.flagged.length) {
    L.push('### ⚠️ Players to watch');
    for (const f of a.flagged) {
      const chance = f.chance != null && !/%/.test(f.news || '') ? ` (${f.chance}% chance of playing)` : '';
      L.push(`- **${f.name}**: ${f.news || 'flagged'}${chance}`);
    }
    L.push('');
  }

  L.push('### Checklist', '- [ ] Transfers', '- [ ] Starting XI and bench order', '- [ ] Captain and vice-captain', `- [ ] Chip${now ? ` (${now.label})` : ': none'}`, '');
  const notes = [];
  if (updatedAt) notes.push(`Data updated ${ukTime(updatedAt)}.`);
  notes.push('Free transfers and selling prices are estimates. If you\'ve already made transfers this week, enter them on the site for an updated plan.');
  if (siteUrl) notes.push(`Details and reasons: ${siteUrl}`);
  L.push(`_${notes.join(' ')}_`);
  return L.join('\n');
}
