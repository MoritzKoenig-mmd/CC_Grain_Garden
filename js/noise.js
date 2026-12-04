// WHAT THIS FILE IS: noise.js is the source of controlled randomness. Two ideas matter here:
// 1. SEEDED RANDOMNESS. Math.random() gives different numbers every time. But a flower must
//    wither in the same pattern on every visitor's screen and after every reload. So this file
//    uses a "pseudo random number generator": a little formula that, started from a given number
//    (the seed), produces a long sequence of numbers that look random but are always the same for
//    the same seed. Keep the seed, and the exact same "random" pattern can be recreated anywhere.
// 2. VALUE NOISE. Pure randomness looks like TV static: every pixel unrelated to its neighbours.
//    Natural things (clouds, rust, moss, decay) are blotchy instead: points close together are
//    similar. Value noise produces that, smooth random hills and valleys. Layering several sizes
//    of it (big blotches, medium, small) gives a natural texture, and that's what makes the
//    flowers crumble in organic patches.

// Small deterministic randomness + value noise, so every flower has its own
// stable withering pattern that can be rebuilt from a seed.

// mulberry32(seed) is a well known tiny random number generator. It hands back a function; each
// call of that function gives the next number of the sequence, between 0 and 1. The lines inside
// scramble the bits of a counter with multiplications and shifts (>>>, ^ and Math.imul work on
// the binary digits). There's nothing more to understand than "mixes numbers thoroughly and
// quickly". ">>> 0" keeps a number a whole, positive, 32 bit number.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// randomSeed(): a fresh random seed, a whole number between 0 and about 4.3 billion (2 to the
// power of 32).
export const randomSeed = () => (Math.random() * 2 ** 32) >>> 0;

// Smooth value noise (w×h) on a lattice with the given cell size. A square one
// draws the same numbers as before it took a height, so saved flowers keep
// their pattern of decay.
// valueNoise(w, h, cell, rand), HOW IT WORKS: imagine a coarse grid laid over the picture, with
// lines every "cell" pixels. At every crossing of that grid (the "lattice") put a random number.
// For each pixel, find the four crossings around it and blend their numbers by how close the
// pixel is to each, so the result changes smoothly from crossing to crossing. Big cells give big
// soft blotches; small cells give fine ones.
function valueNoise(w, h, cell, rand) {
  const gx = Math.ceil(w / cell) + 2;
  const gy = Math.ceil(h / cell) + 2;
  const lattice = new Float32Array(gx * gy);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / cell;
    const y0 = Math.floor(fy);
    let ty = fy - y0;
    // This formula, t times t times (3 minus 2t), called "smoothstep", eases each blend in and
    // out, so no creases show along the grid lines.
    ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = x / cell;
      const x0 = Math.floor(fx);
      let tx = fx - x0;
      tx = tx * tx * (3 - 2 * tx);
      const a = lattice[y0 * gx + x0];
      const b = lattice[y0 * gx + x0 + 1];
      const c = lattice[(y0 + 1) * gx + x0];
      const d = lattice[(y0 + 1) * gx + x0 + 1];
      // The blend of the four corner values a, b, c and d ("bilinear interpolation").
      out[y * w + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return out;
}

// sprayedEdge(...) makes a stencil (like masking tape for spray painting) for the drawing sheet,
// used until the real paper's edge has been measured. It's a rounded square: deep inside, every
// pixel is allowed (1); toward the border fewer and fewer pixels are allowed, at random, so paint
// fades out in grain instead of stopping at a hard line. A bit of value noise makes the border
// wobble as if sprayed by hand.

// A stencil for the drawing sheet: 1 where paint may land, 0 where it may not.
// Toward a rounded border it dissolves into grain, like the sprayed paper
// frame, so a drawing never ends in a hard square edge. `band` is how wide the
// dissolving border is and `radius` how round its corners are (art px; by
// default in proportion to a 144 px sheet).
export function sprayedEdge(size, seed, band = (22 * size) / 144, radius = (30 * size) / 144) {
  const rand = mulberry32(seed);
  const wobble = valueNoise(size, size, (23 * size) / 144, rand); // keeps the outline hand-sprayed, not geometric
  const mask = new Uint8Array(size * size);
  const h = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // The next three lines are a standard formula for "how far is this point from the edge of a
      // rounded rectangle" (negative inside, positive outside). depth then says how far into the
      // border zone the pixel lies, wobbled by the noise, and the chance that the pixel is
      // allowed rises smoothly from 0 on the outside to 1 on the inside.

      // how far inside the rounded square this pixel is
      const qx = Math.abs(x + 0.5 - h) - (h - radius);
      const qy = Math.abs(y + 0.5 - h) - (h - radius);
      const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
      const depth = -outside + (wobble[y * size + x] - 0.5) * band * 0.6;
      let t = Math.min(1, Math.max(0, depth / band));
      t = t * t * (3 - 2 * t);
      mask[y * size + x] = rand() < t ? 1 : 0;
    }
  }
  return mask;
}

// paperEdge(cover, seed): the stencil normally used. studio.js measures, for every pixel, how
// much of it lies on the sprayed paper picture (cover: 0 none, 1 completely). Where the paper is
// solid, paint may land; where the paper's own edge breaks up into grain, the stencil breaks up
// too, with fresh random grains for every drawing.

// A stencil that follows a sprayed sheet of paper: `cover` says how much of
// each art px lies on the paper (0..1). Paint lands where the paper is, and
// where the paper's own edge breaks up into grain the stencil does too, drawn
// afresh from `seed` so no two edges match.
export function paperEdge(cover, seed) {
  const rand = mulberry32(seed);
  const mask = new Uint8Array(cover.length);
  for (let i = 0; i < cover.length; i++) {
    let t = Math.min(1, Math.max(0, (cover[i] - 0.25) / 0.5));
    t = t * t * (3 - 2 * t);
    mask[i] = rand() < t ? 1 : 0;
  }
  return mask;
}

// makeWitherField(size, seed): THE WITHER FIELD, every pixel's secret number that decides when it
// disappears (see flower.js). It's built by layering three sizes of value noise (big blotches
// 42%, medium 30%, small 15%) plus 20% pure randomness for grain. Then comes "rank
// normalisation": all pixels are put in a line by their value and renumbered evenly from 0 to 1
// according to their place in the line. The pattern stays the same (blotches stay blotches), but
// now exactly 30% of pixels are below 0.3, half are below 0.5, and so on, which makes the
// withering move at an even pace.

// The wither field: layered noise plus per-pixel grain, then rank-normalised so
// values are uniformly spread over 0..1. That way a wither level of 0.3 erases
// ~30% of the flower, and 1.0 erases all of it. `k` scales the noise's blobs,
// for drawings on a finer grid (js/config.js DETAIL), so they wither in
// patches of the same size on screen.
export function makeWitherField(size, seed, k = 1) {
  const rand = mulberry32(seed);
  const n1 = valueNoise(size, size, 19 * k, rand);
  const n2 = valueNoise(size, size, 9 * k, rand);
  const n3 = valueNoise(size, size, 4 * k, rand);
  const n = size * size;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    raw[i] = 0.42 * n1[i] + 0.3 * n2[i] + 0.15 * n3[i] + 0.2 * rand();
  }
  // order lists every pixel's position; sorting it by raw value puts the pixels in line from
  // lowest to highest. The pixel at place r in the line then gets the value (r + 0.5) / n: evenly
  // spaced from almost 0 to almost 1.
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  order.sort((a, b) => raw[a] - raw[b]);
  const field = new Float32Array(n);
  for (let r = 0; r < n; r++) field[order[r]] = (r + 0.5) / n;

  // grainA and grainB: two more random numbers per pixel, used by paintWithered (flower.js) for
  // the drying edge.

  // Two extra grain channels used for the drying edge.
  const grainA = new Float32Array(n);
  const grainB = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    grainA[i] = rand();
    grainB[i] = rand();
  }
  return { field, grainA, grainB };
}

// makeDissolveField(w, h, ...): the same idea for pictures of any shape, like the gate or the
// tree, which are far bigger than a flower. Sorting millions of pixels takes a while, so it uses
// a quicker shortcut that gives nearly the same result, a "histogram": drop the values into 4096
// buckets, count how many fall into each, and work out every pixel's approximate place in line
// from those counts.

// The same kind of field for a picture of any size (w×h) in art px, like the
// gate on the way in. Ranked through a fine histogram instead of a full sort,
// which keeps big pictures quick. `blob` scales the blobs, as `k` above.
export function makeDissolveField(w, h, seed, blob = 1) {
  const rand = mulberry32(seed);
  const n1 = valueNoise(w, h, 19 * blob, rand);
  const n2 = valueNoise(w, h, 9 * blob, rand);
  const n3 = valueNoise(w, h, 4 * blob, rand);
  const n = w * h;
  const raw = new Float32Array(n);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = 0.42 * n1[i] + 0.3 * n2[i] + 0.15 * n3[i] + 0.2 * rand();
    raw[i] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  // BINS: the number of buckets. count[b]: how many pixels landed in bucket b. below[b]: how many
  // are in all the buckets before b. A pixel's place in line is then "everyone in the lower
  // buckets, plus how far along its own bucket it is".
  const BINS = 4096;
  const k = (BINS - 1e-3) / (hi - lo || 1);
  const count = new Uint32Array(BINS);
  for (let i = 0; i < n; i++) count[Math.floor((raw[i] - lo) * k)]++;
  const below = new Uint32Array(BINS);
  for (let b = 1; b < BINS; b++) below[b] = below[b - 1] + count[b - 1];
  const field = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const at = (raw[i] - lo) * k;
    const b = Math.floor(at);
    field[i] = (below[b] + (at - b) * count[b] + 0.5) / (n + 1);
  }

  const grainA = new Float32Array(n);
  const grainB = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    grainA[i] = rand();
    grainB[i] = rand();
  }
  return { field, grainA, grainB };
}
