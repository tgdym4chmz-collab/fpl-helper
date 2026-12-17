// Chip rules. The chip list (names and which gameweeks each copy can be played in)
// comes from the FPL game data, so it follows this season's rules automatically.

export const CHIP_LABELS = {
  wildcard: 'Wildcard',
  freehit: 'Free Hit',
  bboost: 'Bench Boost',
  '3xc': 'Triple Captain',
  manager: 'Assistant Manager',
};

/**
 * Works out which chips are used, still available, or expired.
 * @param {Array} chips      bootstrap.chips: [{ id, name, start_event, stop_event }]
 * @param {Array} chipsUsed  team.chips_used: [{ name, event }]
 * @param {number} nextGw    the next gameweek you can still make changes for
 * @returns {Array} [{ id, name, label, start_event, stop_event, state: 'used'|'available'|'expired'|'upcoming', usedIn }]
 */
export function chipStatus(chips, chipsUsed, nextGw) {
  const unmatched = [...(chipsUsed || [])];
  return chips
    .slice()
    .sort((a, b) => a.start_event - b.start_event || a.id - b.id)
    .map((c) => {
      const i = unmatched.findIndex((u) => u.name === c.name && u.event >= c.start_event && u.event <= c.stop_event);
      let state;
      let usedIn = null;
      if (i >= 0) {
        state = 'used';
        usedIn = unmatched[i].event;
        unmatched.splice(i, 1);
      } else if (nextGw > c.stop_event) state = 'expired';
      else if (nextGw < c.start_event) state = 'upcoming';
      else state = 'available';
      return { id: c.id, name: c.name, label: CHIP_LABELS[c.name] || c.name, start_event: c.start_event, stop_event: c.stop_event, state, usedIn };
    });
}
