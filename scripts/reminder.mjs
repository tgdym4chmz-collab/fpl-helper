#!/usr/bin/env node
// Posts the weekly deadline checklist as a GitHub issue in this repo, which
// GitHub then sends to you as a notification (email and/or the GitHub app).
//  - about 26 hours before each deadline: a new issue with the full plan
//  - if the advice changes (e.g. injury news): a comment with the new plan
//  - about 3 hours before: a final check
//  - after the deadline: the issue is closed
//
// In GitHub Actions it uses the built-in GITHUB_TOKEN. Run it on your own
// computer without a token to just print the checklist:  node scripts/reminder.mjs

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WEIGHTS } from '../config/weights.js';
import { weeklyAdvice, adviceFingerprint } from '../js/model/advice.js';
import { seasonLabel } from '../js/model/season.js';
import { decideReminder, formatAdvice, marker, readMarker } from './lib/reminder.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LABEL = 'fpl-reminder';
const readJson = async (rel) => JSON.parse(await readFile(path.join(ROOT, rel), 'utf8'));

const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPOSITORY;

async function gh(method, endpoint, body) {
  const res = await fetch(`https://api.github.com/repos/${repo}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'fpl-helper',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${endpoint}: HTTP ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

async function main() {
  const [bootstrap, fixtures, recent, meta, config] = await Promise.all([
    readJson('data/bootstrap.json'), readJson('data/fixtures.json'), readJson('data/recent.json'),
    readJson('data/meta.json'), readJson('config/team.json'),
  ]);
  const team = await readJson('data/team.json').catch(() => null);
  const lastSeason = await readJson('data/last-season.json').catch(() => null);
  const advice = weeklyAdvice({ bootstrap, fixtures, recent, team, lastSeason }, WEIGHTS, { aheadWeeks: 4 });
  if (!advice) { console.log('No upcoming deadline, or no squad yet: nothing to do.'); return; }
  const season = seasonLabel(bootstrap.events);
  const fp = adviceFingerprint(advice);
  const opts = { events: bootstrap.events, siteUrl: config.siteUrl, mention: config.notifyGithubUser, updatedAt: meta.updatedAt };

  if (!token || !repo) {
    console.log(formatAdvice(advice, { ...opts, heading: `## GW${advice.gw} plan (preview: no GitHub token, so nothing posted)` }));
    return;
  }

  // Find this season's reminder issues (most recent first).
  const issues = await gh('GET', `/issues?labels=${LABEL}&state=all&per_page=30&sort=created&direction=desc`);
  let issue = null;
  for (const it of issues) {
    const m = readMarker(it.body);
    if (!m) continue;
    // Reminders from before season labels were added were all 2026/27.
    const sameSeason = (m.season || '2026/27') === season;
    // Close reminders for gameweeks whose deadline has passed (or from an earlier season).
    if ((!sameSeason || m.gw < advice.gw) && it.state === 'open') {
      await gh('PATCH', `/issues/${it.number}`, { state: 'closed', state_reason: 'completed' });
      console.log(`Closed #${it.number} (GW${m.gw})`);
    }
    if (sameSeason && m.gw === advice.gw && !issue) issue = it;
  }

  // What's been posted for this gameweek so far.
  let state = null;
  if (issue) {
    const posts = [readMarker(issue.body)];
    const comments = await gh('GET', `/issues/${issue.number}/comments?per_page=100`);
    for (const c of comments) { const m = readMarker(c.body); if (m) posts.push(m); }
    state = { posts };
  }

  const action = decideReminder({ now: new Date(), deadline: advice.deadline, issue: state, fingerprint: fp });
  console.log(`GW${advice.gw}: ${action}`);
  const stamp = (kind) => marker({ season, gw: advice.gw, kind, fp, at: new Date().toISOString() });

  if (action === 'create') {
    const created = await gh('POST', '/issues', {
      title: `GW${advice.gw} checklist: deadline ${new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }).format(new Date(advice.deadline))}`,
      body: `${formatAdvice(advice, opts)}\n\n${stamp('create')}`,
      labels: [LABEL],
    });
    console.log(`Created #${created.number}`);
  } else if (action === 'update') {
    await gh('POST', `/issues/${issue.number}/comments`, {
      body: `${formatAdvice(advice, { ...opts, heading: '## 🔄 The advice has changed', mention: config.notifyGithubUser })}\n\n${stamp('update')}`,
    });
  } else if (action === 'final') {
    const last = state.posts[state.posts.length - 1];
    const body = last && last.fp === fp
      ? `## ⏰ Final check: about 3 hours to go\n\n${config.notifyGithubUser ? `@${config.notifyGithubUser} ` : ''}Nothing has changed since the last plan above. ✅ If you've done the checklist, you're set.`
      : formatAdvice(advice, { ...opts, heading: '## ⏰ Final check: the advice has changed' });
    await gh('POST', `/issues/${issue.number}/comments`, { body: `${body}\n\n${stamp('final')}` });
  }
}

main().catch((err) => {
  console.error('Reminder failed:', err.message);
  process.exit(1);
});
