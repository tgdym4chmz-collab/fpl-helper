// Simple shirts in each club's main colours (drawn here, not official kit designs).
// [body, sleeves, pattern colour (optional), pattern]
const KITS = {
  ARS: ['#e0202c', '#ffffff'], AVL: ['#7a1f3d', '#9ccbea'], BOU: ['#d7202a', '#151515', '#151515', 'stripes'], BRE: ['#e52b2f', '#ffffff', '#ffffff', 'stripes'],
  BHA: ['#1a5dc8', '#ffffff', '#ffffff', 'stripes'], CHE: ['#1b3fae', '#1b3fae'], COV: ['#7cc4ee', '#7cc4ee'], CRY: ['#1c4ca6', '#c8283c', '#c8283c', 'stripes'],
  EVE: ['#1f4fb5', '#ffffff'], FUL: ['#ffffff', '#1a1a1a'], HUL: ['#f29a1f', '#161616', '#161616', 'stripes'], IPS: ['#2458c4', '#ffffff'],
  LEE: ['#ffffff', '#ffffff', '#f3d03e', 'band'], LIV: ['#c8102e', '#c8102e'], MCI: ['#7fc0ea', '#ffffff'], MUN: ['#d6232c', '#161616'],
  NEW: ['#161616', '#ffffff', '#ffffff', 'stripes'], NFO: ['#dd1f2d', '#dd1f2d', '#ffffff', 'band'], TOT: ['#ffffff', '#1b2550'], SUN: ['#e22a34', '#ffffff', '#ffffff', 'stripes'],
  // Clubs that come and go between the divisions
  BUR: ['#6d1a38', '#94c4e8'], WOL: ['#f6b01e', '#161616'], WHU: ['#7a2438', '#8cc4ea'], LEI: ['#1f4bb0', '#ffffff'], SOU: ['#dc2633', '#ffffff', '#ffffff', 'stripes'],
  SHU: ['#e0262e', '#ffffff', '#ffffff', 'stripes'], LUT: ['#f2762e', '#1a2550'], MID: ['#dc2230', '#ffffff'], WBA: ['#1b2f6b', '#ffffff', '#ffffff', 'stripes'],
  NOR: ['#f8e12a', '#1a8a4a'], WAT: ['#f5d72f', '#161616'], DER: ['#ffffff', '#161616'], STK: ['#dc2230', '#ffffff', '#ffffff', 'stripes'], BIR: ['#2150b8', '#ffffff'], WRE: ['#d6232c', '#ffffff'], MIL: ['#1d3f8f', '#ffffff'],
};

const BODY = 'M14 3 L10 5 L10 33 Q20 35.5 30 33 L30 5 L26 3 Q20 8 14 3 Z';

export function shirtSvg(short, position) {
  const [body, sleeve, extra, pattern] = position === 'GKP' ? ['#2bd4a0', '#17a67c'] : KITS[short] || ['#7c879e', '#5b6579'];
  const mark = pattern === 'stripes'
    ? [12.5, 18.4, 24.3].map((x) => `<rect x="${x}" y="2" width="3.2" height="33" fill="${extra}"/>`).join('')
    : pattern === 'band' ? `<rect x="10" y="15" width="20" height="4" fill="${extra}"/>` : '';
  const id = `k${short}${position === 'GKP' ? 'g' : ''}`;
  return `<svg class="shirt" viewBox="0 0 40 37" aria-hidden="true">
    <defs><clipPath id="${id}"><path d="${BODY}"/></clipPath></defs>
    <path d="M12 4 L5 7.5 L1 15.5 L7 18.5 L10.5 14 Z M28 4 L35 7.5 L39 15.5 L33 18.5 L29.5 14 Z" fill="${sleeve}" stroke="rgba(0,0,0,.35)" stroke-width=".8"/>
    <path d="${BODY}" fill="${body}"/><g clip-path="url(#${id})">${mark}<rect x="24" y="0" width="8" height="37" fill="rgba(0,0,0,.10)"/></g>
    <path d="${BODY}" fill="none" stroke="rgba(0,0,0,.35)" stroke-width=".8"/>
  </svg>`;
}
