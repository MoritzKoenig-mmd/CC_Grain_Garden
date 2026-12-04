// WHAT THIS FILE IS: stems.js has two jobs.
// 1. ON THE DRAWING SHEET: a new drawing doesn't start blank. A short green stem already comes up
//    from the bottom of the paper, a gentle invitation to draw a flower on top of it. drawStem
//    picks one of eight stem shapes, sometimes mirrors it, and sprays it with a little hand
//    wobble.
// 2. IN THE GARDEN: when a planted drawing has a stem leaving the bottom of the paper, growStem
//    continues it a little way down into the ground, so the flower stands on a stalk instead of
//    floating.

// Predefined stems a new drawing starts with. Each shape is picked at random,
// sometimes mirrored, and drawn with a little hand wobble, so no two match.

import { ART, BASE, DETAIL } from './config.js';
import { sprayPath } from './brush.js';
import { loop, wobble } from './seed.js';
import { mulberry32 } from './noise.js';

// The shapes are laid out in BASE px and sprayed at the drawing's fineness.
const MID = BASE / 2;
const fine = (pts) => pts.map(([x, y]) => [x * DETAIL, y * DETAIL]);

// REACH: each stem is drawn only 50% to 80% of its full height, chosen at random each time. LEAF
// shrinks the leaves a little too.

// How much of each shape below is drawn: the stem is only a hint coming up
// out of the bottom of the paper, so the sheet stays free for the flower.
// Height and sideways bends shrink toward the stem's base, by a different
// amount every time (REACH, from..to), so some hints come up further than others.
const REACH = [0.5, 0.8];
const LEAF = 0.8;

// STEMS: the eight shapes, each described by numbers: where its top ends (x and y on the 144
// grid, where the bottom of the paper is y = 144), how far it bows sideways (bend), how much it
// curves like an S (s), and its leaves (how far up the stem, which side, how big). "name" is only
// a label for humans.

// top: where the stem ends (x, y in art px) · bend: sideways bulge ·
// s: S-curve amount · leaves: [position along stem 0..1, side -1|1, size]
// The shapes are drawn shrunk toward their base (REACH, above).
export const STEMS = [
  { name: 'straight', top: [72, 84], bend: 0, s: 0, leaves: [] },
  { name: 'lean, one leaf', top: [79, 83], bend: 6, s: 0, leaves: [[0.45, -1, 11]] },
  { name: 'arc, one leaf', top: [66, 86], bend: -7, s: 0, leaves: [[0.5, 1, 10]] },
  { name: 's-curve, two leaves', top: [72, 82], bend: 0, s: 6, leaves: [[0.35, 1, 9], [0.62, -1, 8]] },
  { name: 'tall, leaves at the base', top: [72, 77], bend: 2, s: 0, leaves: [[0.16, -1, 12], [0.24, 1, 11]] },
  { name: 'drooping', top: [87, 90], bend: 13, s: 0, leaves: [[0.4, -1, 8]] },
  { name: 'short, big leaf', top: [71, 102], bend: -3, s: 0, leaves: [[0.5, 1, 14]] },
  { name: 'wavy, three leaves', top: [73, 82], bend: -4, s: -4, leaves: [[0.25, 1, 7], [0.45, -1, 7], [0.66, 1, 7]] },
];

// stemPath(...): 41 points from the stem's foot to its top, bowed by "bend" (sin(t times pi):
// most in the middle), curved by "s" (sin(t times 2 pi): one way in the lower half and the other
// way in the upper half, which makes an S) and trembled by wobble.
function stemPath(x0, y0, x1, y1, bend, s, rand) {
  const wb = wobble(rand, 1.1);
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const x = x0 + (x1 - x0) * t + Math.sin(t * Math.PI) * bend + Math.sin(t * Math.PI * 2) * s + wb(t * 4);
    pts.push([x, y0 + (y1 - y0) * t]);
  }
  return pts;
}

// leaf(...): finds the point that far along the stem, steps out to one side at an upward angle,
// and sprays a narrow oval loop there, tilted the same way.

// A leaf as an outlined loop, pointing outward and a little upward.
function leaf(buf, pts, at, side, size, value, r, rand, fringe) {
  const [x, y] = pts[Math.round(at * (pts.length - 1))];
  const ang = side > 0 ? -0.55 : Math.PI + 0.55;
  const cx = x + Math.cos(ang) * size;
  const cy = y + Math.sin(ang) * size;
  sprayPath(buf, ART, fine(loop(cx, cy, size, size * 0.42, ang, rand, 0.7)), r * 0.85 * DETAIL, value, rand, fringe);
}

// drawStem(buf, value, ...): pick a shape at random, flip it left to right half the time (m = -1
// mirrors every sideways number), choose how much of it to draw (reach), start it near the bottom
// middle of the paper with a small random offset, and spray the stem and its leaves. Its brush is
// thinner than a flower stroke.

// Spray a random stem into `buf` using pixel value `value`, with the brush
// `fringe` (as sprayStamp takes it; the default brush if left out).
export function drawStem(buf, value, rand = Math.random, fringe = undefined) {
  const def = STEMS[Math.floor(rand() * STEMS.length)];
  const m = rand() < 0.5 ? -1 : 1; // mirror half of the time
  const reach = REACH[0] + rand() * (REACH[1] - REACH[0]);
  const x0 = MID + (rand() - 0.5) * 8;
  const y0 = BASE - 3;
  const tx = x0 + ((def.top[0] - MID) * m + (rand() - 0.5) * 6) * reach;
  const ty = y0 - (y0 - def.top[1] + (rand() - 0.5) * 6) * reach;
  const r = 2.3 + rand() * 0.5; // thinner than a flower stroke: a hint, not a stalk
  const pts = stemPath(x0, y0, tx, ty, def.bend * m * reach, def.s * m * reach, rand);
  sprayPath(buf, ART, fine(pts), r * DETAIL, value, rand, fringe);
  for (const [at, side, size] of def.leaves) {
    leaf(buf, pts, at, side * m, size * LEAF * (0.85 + rand() * 0.3), value, r, rand, fringe);
  }
}

// ---------- in the garden ----------

// THE GROWN STEM: how much further down a planted flower's stem continues depends on the flower's
// size: 24% of the bloom's width or height, at most 30 BASE pixels. OVERLAP: the grown part
// starts a few rows up, behind the drawing's bottom edge, to cover the grainy edge where the
// paper ended.

// On the sheet the stem is only a hint. Planted, it grows on below the
// drawing by STEM_GROW times the bloom's size (its width or height, whichever
// is bigger), so a big flower stands a little taller than a small one.
// STEM_MAX caps it (art px).
// (STEM_MAX, OVERLAP and the other lengths below are BASE px, times DETAIL.)
const STEM_GROW = 0.24;
const STEM_MAX = 30 * DETAIL;
const OVERLAP = Math.round(8 * DETAIL); // rows it reaches up behind the drawing, to fill the paper's grainy edge

// growStem(...), step by step:
// 1. Measure the drawing row by row: for every row its leftmost and rightmost painted pixel and
//    how many painted pixels it has.
// 2. If the drawing doesn't reach (almost) the bottom of the paper, there's no stem to continue:
//    give up (null).
// 3. Find the bloom's widest row, then walk down until the drawing narrows into a "neck".
//    Everything below that is the stem already drawn. If that's too short, give up.
// 4. Look at the last few rows of the drawn stem: where its centre is, which way it leans, how
//    thick it is and which colour it mostly has (preferring the stem colour).
// 5. Spray a continuation from there down into the ground with the same position, colour and
//    thickness, the lean slowly straightening, a slight random bow and a hand wobble.
// The random numbers come from the flower's seed, so the same drawing always grows the same stem,
// on every screen.

// The rest of a stem that runs off the bottom of the paper: a buffer as wide
// as the drawing and `h` rows tall, standing in the ground. Its top OVERLAP
// rows lie behind the drawing's bottom rows; the drawing stands `lift` art px
// above the ground. It is sprayed in pixel value `prefer` (the stem's colour)
// if that is where the drawing leaves the paper. Null when the drawing doesn't come off the paper's bottom edge as a stem
// (nothing is grown under a flower that floats, or one whose bottom is wide).
// The same drawing and seed always grow the same stem.
export function growStem(pixels, seed, prefer = 0) {
  const minX = new Int16Array(ART).fill(ART);
  const maxX = new Int16Array(ART).fill(-1);
  const sumX = new Float64Array(ART);
  const n = new Uint16Array(ART);
  let top = ART, bottom = -1, left = ART, right = -1;
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      if (!pixels[y * ART + x]) continue;
      if (x < minX[y]) minX[y] = x;
      if (x > maxX[y]) maxX[y] = x;
      sumX[y] += x;
      n[y]++;
    }
    if (n[y]) {
      if (y < top) top = y;
      bottom = y;
      left = Math.min(left, minX[y]);
      right = Math.max(right, maxX[y]);
    }
  }
  // Step 2: the lowest painted row must be within 8 BASE pixels of the paper's bottom.
  if (bottom < ART - 8 * DETAIL) return null;

  // Step 3. span(r) is how wide row r is.

  // the stem already drawn: everything under the bloom, which ends where the
  // drawing first narrows to a neck below its widest row (leaves further
  // down the stem don't count)
  const width = right - left + 1;
  const span = (r) => (n[r] ? maxX[r] - minX[r] + 1 : 0);
  let widest = 0, at = top;
  for (let r = top; r <= bottom; r++) if (span(r) > widest) [widest, at] = [span(r), r];
  let y = at;
  while (y <= bottom && span(y) >= Math.max(10 * DETAIL, widest * 0.4)) y++;
  const drawn = bottom + 1 - y;
  if (drawn < 3 * DETAIL) return null;
  const bloom = Math.max(width, y - top);
  const lift = Math.round(Math.max(4 * DETAIL, Math.min(STEM_MAX, bloom * STEM_GROW)));

  // Step 4. centre(y0, y1) is the average sideways position of all painted pixels in those rows.
  // Comparing the centre of the bottom rows with the rows just above gives the lean: how far the
  // stem shifts sideways per row.

  // carry on where the drawn stem leaves the paper: same place, colour,
  // thickness and lean
  const centre = (y0, y1) => {
    let s = 0, c = 0;
    for (let r = Math.max(0, y0); r <= y1; r++) { s += sumX[r]; c += n[r]; }
    return c ? s / c : null;
  };
  const foot = bottom - Math.min(OVERLAP, drawn) + 1;
  const sx = centre(foot, bottom);
  const ten = Math.round(10 * DETAIL);
  const up = centre(foot - ten, foot - 1) ?? sx;
  const lean = Math.max(-0.6, Math.min(0.6, (sx - up) / ten)); // x per row, going down
  // counts: how many pixels of each colour number are in the stem's last rows, to choose its
  // colour. thick: its average width, which sets the brush radius.
  const counts = new Map();
  let thick = 0, rows = 0;
  for (let r = foot; r <= bottom; r++) {
    if (!n[r]) continue;
    thick += span(r);
    rows++;
    for (let x = minX[r]; x <= maxX[r]; x++) {
      const v = pixels[r * ART + x];
      if (v) counts.set(v, (counts.get(v) || 0) + 1);
    }
  }
  const value = counts.has(prefer) ? prefer : [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const radius = Math.max(2 * DETAIL, Math.min(5 * DETAIL, thick / rows / 1.7));

  // Step 5. A random generator seeded from the flower's own seed (mixed with a fixed number, so
  // it differs from the withering pattern).
  const rand = mulberry32(seed ^ 0x5bd1e995);
  const h = OVERLAP + lift;
  const buf = new Uint8Array(ART * h);
  const wb = wobble(rand, DETAIL);
  const bow = (rand() - 0.5) * 6 * DETAIL;
  const L = h - 1 - (bottom + 1 - foot);
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    // the lean straightens out toward the ground
    const x = sx + lean * L * (t - (t * t) / 2) + Math.sin(t * Math.PI) * bow + wb(t * 3) * t;
    pts.push([x, OVERLAP - (bottom + 1 - foot) + t * L]);
  }
  sprayPath(buf, ART, pts, radius, value, rand);
  return { pixels: buf, h, lift };
}
