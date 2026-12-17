// Decides whether the scheduled GitHub Action should download fresh data this time.
// The Action runs every hour, but only fetches when this says it's worth it, so the
// repo doesn't fill up with identical data commits.

const HOUR = 60 * 60 * 1000;

export const SCHEDULE = {
  normalEveryHours: 6,      // a normal day: refresh every 6 hours
  nearDeadlineHours: 24,    // in the last 24 hours before a deadline...
  nearDeadlineEveryHours: 1, // ...refresh every hour
  afterDeadlineHours: 3,    // after a deadline, refresh so the new gameweek's picks appear
};

/**
 * @param {object} p
 * @param {Date} p.now
 * @param {string|null} p.lastUpdated  ISO time of the last successful fetch
 * @param {string[]} p.deadlines       ISO deadline times of all gameweeks
 * @param {string[]} p.priceChangeTimes ISO times FPL changes prices
 * @returns {{due: boolean, reason: string}}
 */
export function isFetchDue({ now, lastUpdated, deadlines = [], priceChangeTimes = [] }) {
  if (!lastUpdated) return { due: true, reason: 'no previous data' };
  const last = new Date(lastUpdated).getTime();
  const t = now.getTime();
  const age = t - last;
  // Allow a few minutes of slack because GitHub's timer isn't exact.
  const slack = 5 * 60 * 1000;

  if (age >= SCHEDULE.normalEveryHours * HOUR - slack) return { due: true, reason: 'regular refresh' };

  const dl = deadlines.map((d) => new Date(d).getTime());
  const next = dl.filter((d) => d > t).sort((a, b) => a - b)[0];
  if (next && next - t <= SCHEDULE.nearDeadlineHours * HOUR && age >= SCHEDULE.nearDeadlineEveryHours * HOUR - slack) {
    return { due: true, reason: 'deadline within 24 hours' };
  }

  const prev = dl.filter((d) => d <= t).sort((a, b) => b - a)[0];
  if (prev && last < prev && t - prev <= SCHEDULE.afterDeadlineHours * HOUR) {
    return { due: true, reason: 'deadline just passed' };
  }

  const priceChange = priceChangeTimes.map((d) => new Date(d).getTime()).filter((d) => d <= t && d > last);
  if (priceChange.length) return { due: true, reason: 'prices have changed' };

  return { due: false, reason: `last fetched ${Math.round(age / 60000)} minutes ago` };
}
