// A calendar file (.ics) with every remaining FPL deadline, each with a reminder
// 3 hours before. Opens in Apple Calendar, Google Calendar or Outlook.

const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function buildIcs(events, { siteUrl = '', now = new Date(), season = '' } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FPL Helper//Deadlines//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:FPL deadlines${season ? ` ${season}` : ''}`];
  for (const e of events) {
    if (!e.deadline_time || new Date(e.deadline_time) <= now) continue;
    const start = new Date(e.deadline_time);
    const end = new Date(start.getTime() + 15 * 60e3);
    lines.push('BEGIN:VEVENT',
      `UID:fpl-helper-${season.replace('/', '-')}-gw${e.id}@fpl-helper`,
      `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
      `SUMMARY:FPL GW${e.id} deadline`,
      `DESCRIPTION:Check the plan, make transfers and set your captain before the deadline.${siteUrl ? `\\n${siteUrl}` : ''}`,
      ...(siteUrl ? [`URL:${siteUrl}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:FPL GW${e.id} deadline in 3 hours`, 'TRIGGER:-PT3H', 'END:VALARM',
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
