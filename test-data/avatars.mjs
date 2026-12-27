// Drawn profile pictures for the Middle-earth test data: small flat SVG
// portraits, GHOST's own, embedded as data: URIs. Each stays under the API's
// 2000-character limit for profile_picture_url, so a person can still be
// edited and saved in the app.
//
// One portrait = background + body + hair behind the head + ears + head +
// eyes + hair in front + beard + headwear. Coordinates are a 64×64 box.

const SKIN = { light: '#f2d3b8', fair: '#f6dfcb', tan: '#d9a77f', ruddy: '#e8b49a', pale: '#e4e0d6', grey: '#b9c0a8' };

const HAIR_BACK = {
  long: 'M19 27c0-10 6-15 13-15s13 5 13 15v20h-6V30H25v17h-6z',
  shoulder: 'M19 27c0-10 6-15 13-15s13 5 13 15v11h-5V30H24v8h-5z',
  flowing: 'M18 27c0-10 6-16 14-16s14 6 14 16v26h-7V30H25v23h-7z',
};
const HAIR_FRONT = {
  short: 'M20 28c0-10 5-15 12-15s12 5 12 15c-2-6-6-8-12-8s-10 2-12 8z',
  parted: 'M20 28c0-10 5-15 12-15s12 5 12 15c-1-5-4-8-9-8l-3 3-1-3c-6 0-10 3-11 8z',
  slick: 'M20 27c0-9 5-14 12-14s12 5 12 14c-3-4-8-6-12-6s-9 1-12 6z',
  fringe: 'M20 31c-1-4 0-8 2-9-1 3 0 6 1 9zM44 31c1-4 0-8-2-9 1 3 0 6-1 9z',
  wisps: 'M27 16c1 2 0 5-1 6M33 15c0 3-1 5-2 7M38 17c0 2-1 4-2 5',
};
const curls = (c) => {
  const pts = [[21, 24], [23, 19], [27, 16], [32, 15], [37, 16], [41, 19], [43, 24]];
  return pts.map(([x, y]) => `<circle cx='${x}' cy='${y}' r='4.2' fill='${c}'/>`).join('');
};
const BEARD = {
  long: 'M21 31c0 13 5 24 11 26 6-2 11-13 11-26-3 5-6 8-11 8s-8-3-11-8z',
  full: 'M20 30c0 10 5 17 12 18 7-1 12-8 12-18-3 5-7 8-12 8s-9-3-12-8z',
  big: 'M17 29c-1 14 6 26 15 28 9-2 16-14 15-28-4 7-9 10-15 10s-11-3-15-10z',
  short: 'M22 32c1 6 5 9 10 9s9-3 10-9c-3 3-6 4-10 4s-7-1-10-4z',
};

const p = (d, fill, extra = '') => `<path d='${d}' fill='${fill}'${extra}/>`;

const portrait = (o) => {
  const skin = SKIN[o.skin || 'light'];
  const parts = [
    `<rect width='64' height='64' fill='${o.bg}'/>`,
    p('M8 64c0-14 10-21 24-21s24 7 24 21z', o.coat),
    o.collar ? p('M26 43l6 8 6-8z', o.collar) : '',
    `<rect x='28' y='36' width='8' height='8' fill='${skin}'/>`,
    o.hairBack ? p(HAIR_BACK[o.hairBack], o.hair) : '',
    o.ears ? p('M21 27l-6-8 7 4zM43 27l6-8-7 4z', skin) : '',
    `<ellipse cx='32' cy='28' rx='${o.wide ? 12.5 : 11}' ry='12.5' fill='${skin}'/>`,
    o.cheeks ? `<circle cx='25' cy='33' r='2' fill='#e98f8f' opacity='.5'/><circle cx='39' cy='33' r='2' fill='#e98f8f' opacity='.5'/>` : '',
    o.eyes === 'big'
      ? `<circle cx='27' cy='28' r='3.2' fill='#eef4d0'/><circle cx='37' cy='28' r='3.2' fill='#eef4d0'/><circle cx='27' cy='28' r='1.6' fill='#2b3a1e'/><circle cx='37' cy='28' r='1.6' fill='#2b3a1e'/>`
      : `<circle cx='27.5' cy='29' r='1.3' fill='#2a2522'/><circle cx='36.5' cy='29' r='1.3' fill='#2a2522'/>`,
    o.brows ? p('M24 25.5l6 1M40 25.5l-6 1', 'none', ` stroke='${o.brows}' stroke-width='1.6' stroke-linecap='round'`) : '',
    o.mouth !== false ? p('M29.5 34.5q2.5 1.6 5 0', 'none', ` stroke='#8a5a4a' stroke-width='1.1' stroke-linecap='round'`) : '',
    o.mark ? `<circle cx='36' cy='33' r='1' fill='#c0504d'/>` : '',
    o.curls ? curls(o.hair) : '',
    o.hairFront === 'wisps' ? p(HAIR_FRONT.wisps, 'none', ` stroke='${o.hair}' stroke-width='1.2'`) : o.hairFront ? p(HAIR_FRONT[o.hairFront], o.hair) : '',
    o.beard ? p(BEARD[o.beard], o.beardColour || o.hair) : '',
    o.beard ? p('M29 35q3 1.5 6 0', 'none', ` stroke='#6b5d55' stroke-width='1' stroke-linecap='round'`) : '',
    o.hat === 'wizard' ? p('M20 18L38 0l6 18z', o.hatColour) + p('M12 18h40l-5 3.5H17z', o.hatColour) : '',
    o.hat === 'helm' ? p('M19 25c0-9 6-14 13-14s13 5 13 14z', '#8d8f94') + `<rect x='30.5' y='24' width='3' height='8' fill='#6f7176'/>` : '',
    o.hat === 'dark' ? p('M18 40V24c0-10 6-15 14-15s14 5 14 15v16l-6-3V26H24v11zM20 14l-4-10 8 7zM44 14l4-10-8 7zM32 9l0-8 3 8z', '#1d1d22')
      + `<rect x='24' y='26' width='16' height='3' fill='#1d1d22'/><path d='M25 30h5M34 30h5' stroke='#ff7b1c' stroke-width='2'/>` : '',
    o.hat === 'crown' ? p('M21 18l2-6 3 4 6-6 6 6 3-4 2 6z', '#e2b33c') : '',
    o.hat === 'circlet' ? p('M21 21q11-4 22 0', 'none', ` stroke='${o.hatColour || '#d8dde6'}' stroke-width='1.4'`) + `<circle cx='32' cy='19' r='1.4' fill='${o.gem || '#bfe3ff'}'/>` : '',
    o.hat === 'hood' ? p('M15 40c0-18 7-29 17-29s17 11 17 29l-5-4c0-11-5-18-12-18s-12 7-12 18z', o.hatColour) : '',
  ];
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>${parts.join('')}</svg>`;
};

// Muted backgrounds so the faces carry the colour.
const AVATARS = {
  1: { bg: '#cfe3c8', coat: '#5d7a3a', collar: '#e9e4d0', hair: '#5a3a22', curls: true },                 // Frodo
  2: { bg: '#e6dcc3', coat: '#7a5a3a', collar: '#efe6cf', hair: '#9a6b3e', curls: true, skin: 'tan', wide: true, cheeks: true }, // Sam
  3: { bg: '#f0d9c4', coat: '#a3372e', collar: '#efe2c4', hair: '#e8e4dc', curls: true, skin: 'ruddy' },    // Bilbo
  4: { bg: '#bcc7c0', coat: '#7d8576', hair: '#e1e1d6', hairFront: 'wisps', skin: 'grey', eyes: 'big', mouth: false }, // Sméagol
  5: { bg: '#3a2420', coat: '#121214', hat: 'dark', mouth: false },                                       // Sauron
  6: { bg: '#d3dfcf', coat: '#3f5c3b', hair: '#6d4a2c', hairBack: 'shoulder', hairFront: 'parted', beard: 'short', beardColour: '#8a6643' }, // Faramir
  7: { bg: '#d9dde3', coat: '#7d8590', hair: '#c9ccd1', hairBack: 'long', beard: 'long', hat: 'wizard', hatColour: '#6d747f', brows: '#b4b7bc' }, // Gandalf
  8: { bg: '#d8d2c4', coat: '#3c4636', collar: '#6b5a43', hair: '#2f251d', hairBack: 'shoulder', hairFront: 'parted', beard: 'short', beardColour: '#3b2f25', skin: 'tan' }, // Aragorn
  9: { bg: '#dbe8d4', coat: '#55783f', collar: '#a2864c', hair: '#ead28a', hairBack: 'flowing', hairFront: 'slick', ears: true, skin: 'fair' }, // Legolas
  10: { bg: '#e8d5c0', coat: '#6b4a2f', hair: '#b4532a', beard: 'big', hat: 'helm', skin: 'ruddy', wide: true, brows: '#a14a25' }, // Gimli
  11: { bg: '#e3cfc9', coat: '#7c2f2f', collar: '#8b6a4f', hair: '#8a4b2a', hairBack: 'shoulder', hairFront: 'parted', beard: 'short', skin: 'ruddy' }, // Boromir
  12: { bg: '#d6e0ea', coat: '#4d6c8a', collar: '#e7dcc0', hair: '#9b6a3c', curls: true, cheeks: true },   // Merry
  13: { bg: '#ece2c8', coat: '#5b7d6a', collar: '#e3cf8f', hair: '#a85a2c', curls: true, cheeks: true },   // Pippin
  14: { bg: '#bfc6d3', coat: '#f3f3f6', collar: '#c9cbd4', hair: '#f7f7f9', hairBack: 'flowing', hairFront: 'slick', beard: 'long', beardColour: '#e6e7ec', brows: '#9a9ca6', skin: 'light' }, // Saruman
  15: { bg: '#c9ccd2', coat: '#1e1f24', hair: '#17171b', hairBack: 'shoulder', hairFront: 'slick', skin: 'pale', brows: '#17171b', mouth: false }, // Gríma
  16: { bg: '#e7dcc6', coat: '#3f5d35', collar: '#c2a14a', hair: '#cfc2a0', hairBack: 'shoulder', beard: 'full', hat: 'crown', skin: 'ruddy' }, // Théoden
  17: { bg: '#e9e4f0', coat: '#e9e6df', collar: '#b5a46a', hair: '#e6c46a', hairBack: 'flowing', hairFront: 'parted', skin: 'fair' }, // Éowyn
  18: { bg: '#ddd2e4', coat: '#5d3f74', collar: '#e8dcc5', hair: '#2e2420', hairFront: 'slick', mark: true, cheeks: true, wide: true }, // Lotho
  19: { bg: '#d6cdc0', coat: '#5c4a3a', hair: '#3d342c', hairFront: 'short', beard: 'short', beardColour: '#55493f', brows: '#2d2621', skin: 'tan' }, // Bill Ferny
  20: { bg: '#efe1c8', coat: '#f1ede4', collar: '#8a5a3a', hair: '#8a7a6a', hairFront: 'fringe', skin: 'ruddy', wide: true, cheeks: true }, // Barliman
  21: { bg: '#e0d3dc', coat: '#6a2f45', collar: '#c3a35a', hair: '#251c1a', hairBack: 'flowing', hairFront: 'parted', ears: true, hat: 'circlet', hatColour: '#d6d6dc', skin: 'fair' }, // Elrond
  22: { bg: '#e3ecf2', coat: '#f4f6f8', collar: '#d7c58c', hair: '#f0dfa6', hairBack: 'flowing', hairFront: 'parted', ears: true, hat: 'circlet', gem: '#fff6c2', skin: 'fair' }, // Galadriel
  23: { bg: '#dfe3f0', coat: '#5a6ea3', collar: '#d6d6e6', hair: '#1f1a20', hairBack: 'flowing', hairFront: 'parted', ears: true, hat: 'circlet', hatColour: '#dfe3ee', gem: '#ffffff', skin: 'fair' }, // Arwen
};

// data: URI with only the characters that must be escaped encoded (smaller
// than base64, and readable in the JSON).
const toDataUri = (svg) => `data:image/svg+xml,${svg.replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/"/g, "'")}`;

export const MAX_URL = 2000; // profilePictureUrl in backend/middleware/schemas.js

export const avatarFor = (id) => {
  const o = AVATARS[id];
  if (!o) return null;
  const uri = toDataUri(portrait(o));
  if (uri.length > MAX_URL) throw new Error(`Avatar for person ${id} is ${uri.length} characters (max ${MAX_URL})`);
  return uri;
};
