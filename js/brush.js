// WHAT THIS FILE IS: brush.js is the spray can. Every mark in the piece is made with these few
// functions: people's strokes, the stems, the starter flowers, the album's yellow line, even the
// tree and gate pictures made by tools/make-assets.mjs. The brush doesn't draw smooth lines. It
// throws lots of single specks (pixels) around the pointer, most close to the centre and fewer
// further out, like the mist of a real spray can.
//
// It paints into a "palette buffer": one long list of numbers, one per pixel, row after row,
// where each number is a colour number (0 is empty). The pixel in row y, column x sits at
// position y times the width, plus x.

// Spray-can brush on a palette-indexed pixel buffer. Points are scattered with
// a gaussian falloff so strokes get a dense core and a speckled fringe, like
// the reference drawings.

// gauss(rand) gives a random number from a "bell curve" (a normal distribution): usually close to
// 0, sometimes further away, rarely far. That's exactly how spray falls: dense in the middle,
// thinning out. It uses the Box Muller formula, a classic way to turn two ordinary random numbers
// into one bell curve number. The while loops avoid 0, because the logarithm of 0 doesn't exist.
function gauss(rand) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// How a stroke is sprayed (all but `amount` and `range` can be left out):
// - amount: the share of specks that stray from the core (0..0.9)
// - range: how far they travel, as a multiple of the radius. More fringe adds
//   specks rather than taking them from the core, so the core stays as dense.
// - spread: how wide the core is, as a multiple of the radius. Lower gives a
//   tight stroke with a crisp edge, higher a soft, misty one.
// - density: specks per art px² of the brush. Lower lets the paper show
//   through the stroke, higher fills it in.
// - speck: each speck's size in art px (1 is the finest grain there is).
// FRINGE: the default texture values, described just above. Dev mode overrides them (see
// sprayFringe in settings.js).
export const FRINGE = { amount: 0.05, range: 0.95, spread: 0.42, density: 1.7, speck: 1 };

// sprayStamp(...) sprays one puff at point (cx, cy) with radius r, in colour number "value".
// First it works out how many specks to throw: more for a bigger brush or denser settings, fewer
// when each speck is bigger. Then, for each speck: decide whether it's a stray one (with chance
// "amount"), pick its distance from the centre from the bell curve (wider for strays), and set
// that pixel (or, for bigger specks, a little square of pixels) to the colour number. Specks that
// land outside the grid are skipped. Erasing is the very same thing with value 0.

// `size` is the buffer's width; a buffer that isn't square passes its `height` too.
export function sprayStamp(buf, size, cx, cy, r, value, rand = Math.random, fringe = FRINGE, height = size) {
  const amount = Math.min(0.9, Math.max(0, fringe.amount));
  const spread = fringe.spread ?? FRINGE.spread;
  const density = fringe.density ?? FRINGE.density;
  const speck = Math.max(1, Math.round(fringe.speck ?? 1));
  // bigger specks cover more each, so fewer of them land
  const count = Math.ceil(((r * r * density + 2) * (1 - FRINGE.amount)) / (1 - amount) / (speck * speck));
  const off = (speck - 1) / 2;
  for (let i = 0; i < count; i++) {
    // a few stray specks travel further out
    const sd = rand() < amount ? r * fringe.range : r * spread;
    const x0 = Math.round(cx + gauss(rand) * sd - off);
    const y0 = Math.round(cy + gauss(rand) * sd - off);
    if (speck === 1) {
      if (x0 < 0 || y0 < 0 || x0 >= size || y0 >= height) continue;
      buf[y0 * size + x0] = value;
      continue;
    }
    for (let y = Math.max(0, y0); y < Math.min(height, y0 + speck); y++) {
      for (let x = Math.max(0, x0); x < Math.min(size, x0 + speck); x++) buf[y * size + x] = value;
    }
  }
}

// sprayLine(...): a stroke from one point to the next. The pointer jumps between positions as it
// moves, so the gap is filled with puffs at small even steps (every 0.3 brush radius, and at
// least every 0.6 pixel), overlapping enough to look continuous.
export function sprayLine(buf, size, x0, y0, x1, y1, r, value, rand = Math.random, fringe = FRINGE, height = size) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / Math.max(0.6, r * 0.3)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    sprayStamp(buf, size, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, value, rand, fringe, height);
  }
}

// sprayPath(...): a whole path of points, sprayed line by line from each point to the next.
export function sprayPath(buf, size, points, r, value, rand = Math.random, fringe = FRINGE) {
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    sprayLine(buf, size, ax, ay, bx, by, r, value, rand, fringe);
  }
}

// bufferToImage(buf, img, rgb): turn colour numbers into real colours. Each pixel's number is
// looked up in the rgb table and its red, green, blue and full opacity are written into the
// picture data; empty pixels (0) become transparent.

// Paint a palette buffer into ImageData (transparent where empty).
export function bufferToImage(buf, img, rgb) {
  const d = img.data;
  for (let i = 0, j = 0; i < buf.length; i++, j += 4) {
    const v = buf[i];
    if (v) {
      const c = rgb[v];
      d[j] = c[0];
      d[j + 1] = c[1];
      d[j + 2] = c[2];
      d[j + 3] = 255;
    } else {
      d[j + 3] = 0;
    }
  }
}
