// WHAT THIS FILE IS: seed.js draws the six starter flowers a brand new garden begins with
// (main.js sows them into a new room, or on a first visit when gardening alone). They aren't
// pictures: code draws them step by step with the same spray brush people use. Each is drawn from
// a fixed seed number, so they come out the same every time. ("Seed" here means the starting
// number for randomness, not a plant seed, though the double meaning fits.)

// A handful of hand-drawn-looking flowers so a first visit isn't an empty
// field. They are drawn with the same spray brush people use, and start at
// different ages so the withering is visible straight away.

import { ART, BASE, DETAIL, LEGACY_PALETTE } from './config.js';
import { lifespanMs } from './settings.js';
import { sprayPath } from './brush.js';
import { mulberry32 } from './noise.js';

// TAU is a full circle in radians (2 times pi, about 6.28). Code measures angles in radians: a
// quarter turn is TAU / 4.
const TAU = Math.PI * 2;

// spray(...): the shapes below are designed on the 144 grid; this multiplies every point by
// DETAIL so they land in the right place on the finer grid.

// The seed flowers are laid out in BASE px and sprayed at the drawing's fineness.
const spray = (buf, pts, r, color, rand) =>
  sprayPath(buf, ART, pts.map(([x, y]) => [x * DETAIL, y * DETAIL]), r * DETAIL, color, rand);

// wobble(rand, amt): a "hand tremor". It adds up three sine waves of different speeds (3, 7 and
// 13) with random starting points. Give it a position along a line and it returns a small,
// smooth, irregular offset, so lines look hand drawn rather than ruler straight. amt sets how
// strong the tremor is.
export function wobble(rand, amt) {
  const a = rand() * TAU, b = rand() * TAU, c = rand() * TAU;
  return (t) => amt * (Math.sin(t * 3 + a) * 0.6 + Math.sin(t * 7 + b) * 0.3 + Math.sin(t * 13 + c) * 0.1);
}

// loop(cx, cy, rx, ry, rot, ...): a hand drawn oval. It walks round an ellipse (centre cx, cy;
// radii rx and ry) in 48 steps using cos and sin (the standard way to get points on a circle),
// lets the radius wobble, turns the whole shape by rot, and goes 3 steps past its start so the
// loop overlaps itself a little, like a real pen stroke.
export function loop(cx, cy, rx, ry, rot, rand, wob = 1.5) {
  const pts = [];
  const wb = wobble(rand, wob);
  const n = 48;
  const start = rand() * TAU;
  for (let i = 0; i <= n + 3; i++) {
    const t = start + (i / n) * TAU;
    const ex = Math.cos(t) * (rx + wb(t));
    const ey = Math.sin(t) * (ry + wb(t + 1));
    pts.push([cx + ex * Math.cos(rot) - ey * Math.sin(rot), cy + ex * Math.sin(rot) + ey * Math.cos(rot)]);
  }
  return pts;
}

// stem(...): a slightly bent, wobbly line from (x0, y0) down to (x1, y1). sin(t times pi) is 0 at
// both ends and 1 in the middle, so "bend" bows the middle of the line sideways.
function stem(x0, y0, x1, y1, bend, rand) {
  const pts = [];
  const wb = wobble(rand, 1.2);
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    const x = x0 + (x1 - x0) * t + Math.sin(t * Math.PI) * bend + wb(t * 4);
    pts.push([x, y0 + (y1 - y0) * t]);
  }
  return pts;
}

// petalFlower: petals as ovals set in a circle (k / petals times TAU spaces them evenly round), a
// small round centre, and a stem down to the bottom of the paper.
function petalFlower(buf, rand, { cx, cy, petals, pr, color, r }) {
  const rot = rand() * TAU;
  for (let k = 0; k < petals; k++) {
    const a = rot + (k / petals) * TAU;
    const d = pr * 1.05;
    spray(buf, loop(cx + Math.cos(a) * d, cy + Math.sin(a) * d, pr * 0.78, pr * 0.52, a, rand), r, color, rand);
  }
  spray(buf, loop(cx, cy, pr * 0.42, pr * 0.42, 0, rand, 0.8), r, color, rand);
  spray(buf, stem(cx, cy + pr * 1.7, cx + (rand() - 0.5) * 24, BASE - 3, (rand() - 0.5) * 18, rand), r, color, rand);
}

// starFlower: a five pointed star whose corners alternate between far points (R) and inner
// corners (0.45 R), plus a stem.
function starFlower(buf, rand, { cx, cy, R, color, r }) {
  const rot = -Math.PI / 2 + (rand() - 0.5) * 0.4;
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const a = rot + (i / 10) * TAU;
    const rr = (i % 2 ? R * 0.45 : R) * (0.9 + rand() * 0.2);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  spray(buf, pts, r, color, rand);
  spray(buf, stem(cx, cy + R * 0.5, cx - 18, BASE - 3, 10, rand), r, color, rand);
}

// clover: four round leaves set diagonally, plus a stem.
function clover(buf, rand, { cx, cy, pr, color, r }) {
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k / 4) * TAU;
    spray(buf, loop(cx + Math.cos(a) * pr, cy + Math.sin(a) * pr, pr * 0.85, pr * 0.85, 0, rand), r, color, rand);
  }
  spray(buf, stem(cx, cy + pr * 1.6, cx + 6, BASE - 3, -8, rand), r, color, rand);
}

// tulip: a cup shape given as a list of corner points, a stem, and a little leaf near the bottom.
function tulip(buf, rand, { cx, cy, s, color, r }) {
  const cup = [
    [cx - s, cy - s * 0.9], [cx - s * 0.9, cy + s * 0.4], [cx - s * 0.4, cy + s],
    [cx + s * 0.4, cy + s], [cx + s * 0.9, cy + s * 0.4], [cx + s, cy - s * 0.9],
    [cx + s * 0.45, cy - s * 0.3], [cx, cy - s * 1.05], [cx - s * 0.45, cy - s * 0.3], [cx - s, cy - s * 0.9],
  ];
  spray(buf, cup, r, color, rand);
  spray(buf, stem(cx, cy + s, cx + 4, BASE - 3, 6, rand), r, color, rand);
  spray(buf, loop(cx - 16, BASE - 30, 12, 5, -0.6, rand, 0.6), r * 0.8, color, rand);
}

// seedFlowers(): build the six starter flowers. make(...) creates an empty grid and lets one of
// the drawing functions above paint into it with a seeded random generator (mulberry32), so the
// result is identical every time. Each entry says where the flower stands (nx, ny), its "age"
// (how far through its life it already is, so the garden shows flowers at different stages of
// withering straight away) and its drawing. "color: 1" means colour number 1 of the old palette.
export function seedFlowers() {
  const now = Date.now();
  const make = (draw, opts, seed) => {
    const buf = new Uint8Array(ART * ART);
    draw(buf, mulberry32(seed), opts);
    return buf;
  };
  return [
    { nx: 0.12, ny: 0.55, age: 0.08, pixels: make(petalFlower, { cx: 70, cy: 50, petals: 5, pr: 22, color: 1, r: 5 }, 11) },
    { nx: 0.24, ny: 0.15, age: 0.42, pixels: make(petalFlower, { cx: 68, cy: 52, petals: 4, pr: 24, color: 2, r: 5.2 }, 23) },
    { nx: 0.33, ny: 0.8, age: 0.62, pixels: make(starFlower, { cx: 74, cy: 54, R: 44, color: 1, r: 5 }, 5) },
    { nx: 0.46, ny: 0.35, age: 0.22, pixels: make(clover, { cx: 72, cy: 50, pr: 20, color: 7, r: 4.4 }, 42) },
    { nx: 0.56, ny: 0.7, age: 0.8, pixels: make(tulip, { cx: 72, cy: 56, s: 26, color: 6, r: 4.8 }, 9) },
    { nx: 0.68, ny: 0.25, age: 0.35, pixels: make(petalFlower, { cx: 72, cy: 48, petals: 6, pr: 18, color: 4, r: 4.4 }, 77) },
  // Finally each age becomes a starting time in the past: a flower of age 0.42 started its clock
  // 42% of a lifespan ago.
  ].map(({ age, ...rest }) => ({ ...rest, colors: LEGACY_PALETTE, tendedAt: now - age * lifespanMs() }));
}
