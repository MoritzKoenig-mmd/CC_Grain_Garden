// WHAT THIS FILE IS: store.js turns flowers into storable text and back again. Two kinds of
// storage use it: localStorage, the browser's own little notebook (used when gardening alone, and
// for this browser's copy of the album), and the shared online room, which receives the same
// compact text descriptions ("records") through main.js. The tricky part is making a drawing
// small: a 288 by 288 drawing is 82,944 numbers, too many to pass around comfortably, so it's
// compressed first.

// Persistence in this browser's localStorage: the garden when it can't reach
// the shared room (js/shared.js), and this browser's copy of the flowers kept
// in it (the album itself is shared, js/album.js).

import { ART, BASE } from './config.js';

// The labels under which the garden and the album are saved in localStorage. "v1" marks the
// format's version.
const KEY = 'grain-garden/v1';
const ALBUM_KEY = 'grain-garden/album/v1';

// encode(buf) uses RUN LENGTH ENCODING, a classic and simple compression. A drawing is mostly
// long stretches of the same value (rows of empty paper are all 0). Instead of writing
// 0,0,0,0,0,0 it writes "value 0, six times", so the result is pairs: value, how many. A run
// stops at 255 so each count fits in one byte (a number from 0 to 255). Example: [0,0,0,3,3,0]
// becomes [0,3, 3,2, 0,1].

// Run-length encode a palette buffer: [value, run, value, run, ...] -> base64.
export function encode(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    const v = buf[i];
    let run = 1;
    while (i + run < buf.length && buf[i + run] === v && run < 255) run++;
    out.push(v, run);
    i += run;
  }
  // The pairs are then turned into characters and into "base64" (btoa): a way of writing any data
  // with only ordinary letters, digits, + and /, so it can be saved as text.
  let s = '';
  for (let k = 0; k < out.length; k++) s += String.fromCharCode(out[k]);
  return btoa(s);
}

// decode(str, length): the reverse. Undo the base64 (atob), then read the pairs and fill the
// grid: "value v, run times".
export function decode(str, length) {
  const s = atob(str);
  const buf = new Uint8Array(length);
  let p = 0;
  for (let k = 0; k + 1 < s.length; k += 2) {
    const v = s.charCodeAt(k);
    const run = s.charCodeAt(k + 1);
    buf.fill(v, p, p + run);
    p += run;
  }
  return buf;
}

// resample(buf, from, to): resize a square drawing, say from 144 by 144 to 288 by 288, needed
// when a flower was drawn at another fineness. "Nearest neighbour" means each new pixel copies
// the closest old pixel exactly; values are never blended, because the pixel values are colour
// NUMBERS, not colours (blending colour no. 2 and colour no. 4 into "no. 3" would be nonsense).

// Scale a square palette buffer `from` px per side to `to` px per side,
// nearest neighbour (no colours get mixed, it's a palette).
export function resample(buf, from, to) {
  if (from === to) return buf;
  const out = new Uint8Array(to * to);
  const k = from / to;
  for (let y = 0; y < to; y++) {
    const row = Math.min(from - 1, Math.floor((y + 0.5) * k)) * from;
    for (let x = 0; x < to; x++) out[y * to + x] = buf[row + Math.min(from - 1, Math.floor((x + 0.5) * k))];
  }
  return out;
}

// sizeOf(record): the grid size a stored drawing was made on. Older records didn't say, so they
// count as BASE (144). The checks guard against nonsense values.

// The grid a stored drawing was made on: records from before they said are BASE.
export const sizeOf = (r) => (Number.isInteger(r?.size) && r.size >= 16 && r.size <= 1024 ? r.size : BASE);

// decodeGrid: unpack a stored drawing and resize it to this page's grid (ART).

// A stored drawing's pixels on this page's grid (ART px per side).
export function decodeGrid(str, size = BASE) {
  return resample(decode(str, size * size), size, ART);
}

// load(): read the garden saved in this browser. JSON.parse turns stored text back into data;
// .map(...) unpacks every flower's pixels.

// Returns null on a first visit (nothing stored yet), otherwise an array.
export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw == null) return null;
    return JSON.parse(raw).map((r) => ({ ...r, pixels: decodeGrid(r.pixels, sizeOf(r)) }));
  } catch {
    return null;
  }
}

// toRecord(f): the flower as plain data, which is how it is saved and sent to the room:
// - id: its unique name; rev: a version tag that changes with every redrawing;
// - nx, ny: its position as fractions of the garden (0.5 is the middle);
// - colors: its own colour list; seed: the number its pattern of withering is generated from (see
//   noise.js);
// - tendedAt: when its withering clock started; size and pixels: its grid size and its compressed
//   drawing.

// A flower as stored, here and in the shared room.
export function toRecord(f) {
  return {
    id: f.id,
    rev: f.rev, // changes whenever the drawing does
    nx: f.nx,
    ny: f.ny,
    colors: [...f.colors],
    seed: f.seed,
    // time spent being tended doesn't count toward withering
    tendedAt: f.pausedAt == null ? f.tendedAt : f.tendedAt + (Date.now() - f.pausedAt),
    size: ART, // the grid it's drawn on (see DETAIL in js/config.js)
    pixels: encode(f.pixels),
  };
}

// isRecord(r): data in the shared room can come from anybody, so it's checked before use. Does it
// have an id, pixels as text, a list of proper #rrggbb colours, and real numbers for its
// position, seed and clock? If not, it's ignored.

// Is this a flower record we can grow (it may have come from anyone)?
export function isRecord(r) {
  return (
    !!r && typeof r.id === 'string' && typeof r.pixels === 'string' && Array.isArray(r.colors) &&
    r.colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) &&
    [r.nx, r.ny, r.seed, r.tendedAt].every(Number.isFinite)
  );
}

// save(flowers): write the whole garden into localStorage as text. If the browser refuses
// (storage full or switched off), nothing breaks; the garden just won't be remembered.
export function save(flowers) {
  try {
    localStorage.setItem(KEY, JSON.stringify(flowers.map(toRecord)));
  } catch {
    /* storage full or blocked: the garden still works for this visit */
  }
}

// loadAlbum and saveAlbum: the same, for this browser's copy of the album.

// The album: kept flowers, stored as they were (pixels stay encoded).
export function loadAlbum() {
  try {
    const list = JSON.parse(localStorage.getItem(ALBUM_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Returns false when the browser refuses (storage full or blocked).
export function saveAlbum(entries) {
  try {
    localStorage.setItem(ALBUM_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}
