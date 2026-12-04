// WHAT THIS FILE IS: places.js draws the small gate (top left) and the small tree (on the right)
// at the back of the garden: the doors to the two other places. garden.js paints them on its
// canvas, behind the flowers. Each has a rectangle ("rect") that the garden checks for presses,
// and an invisible keyboard button kept on top of it. "Place" is the shared parent class;
// TreePlace and GatePlace extend it.

// The places you can go from the garden, drawn far off at the back of it,
// behind the flowers: the gate you came in by, its fence running off the left
// edge, and the tree in the top right corner, running off the right edge,
// simpler from here (the close-up is js/tree.js). The garden draws them and takes the pointer for
// them, like it does for flowers: hovering one shows it can be pressed,
// pressing it goes there. Each also has an invisible button over it, so a
// keyboard can get there too.

import { loadPicture, runLeft } from './picture.js';

// GATE_LINE and TREE_LINE: how far down the screen each one stands (26% and 50%).

// Where things stand, as a share of the screen's height: the gate high up at
// the back, out of the flowers' way, and the tree. New flowers are planted in
// front of both (garden.js).
const GATE_LINE = 0.26;
const TREE_LINE = 0.5;

class Place {
  // The constructor connects the keyboard button: clicking it goes there; reaching it by keyboard
  // highlights the place and scrolls it into view. Then it starts loading the pictures; "ready"
  // is a promise that is kept once they've loaded.
  constructor(button, go) {
    this.button = button;
    this.go = go;
    this.focused = false;
    this.rect = null;
    button.addEventListener('click', () => go());
    button.addEventListener('focus', () => {
      this.focused = button.matches(':focus-visible');
      this.onFocus?.(this); // the garden scrolls it into view
    });
    button.addEventListener('blur', () => (this.focused = false));
    this.ready = this.load();
  }

  // hit(px, py): is that garden point inside the place's rectangle?
  hit(px, py) {
    const r = this.rect;
    return !!r && px >= r.x && py >= r.y && px <= r.x + r.w && py <= r.y + r.h;
  }

  // placeButton(view): position the invisible button over the visible part of the place, turning
  // the garden position into a screen position.

  // The keyboard's button sits over what it's for (the part on screen), so a
  // screen reader's outline lands in the right place too. The rect is in the
  // garden's own px; `view` is how far the garden is scrolled.
  placeButton(view = 0) {
    const r = this.rect;
    if (!r) return;
    const x0 = Math.max(0, r.x - view);
    const x1 = Math.min(window.innerWidth, r.x + r.w - view);
    Object.assign(this.button.style, { left: `${x0}px`, top: `${r.y}px`, width: `${Math.max(0, x1 - x0)}px`, height: `${r.h}px` });
  }
}

// ---------- the tree, far off ----------

// Measurements for the small tree picture (made by tools/make-assets.mjs at 1.3 times its
// drawing's size, K): where its foot is, where the swing hangs and where the ropes are tied.
// SHOWN: 64% of the picture is visible; the rest runs off the garden's right edge.

// The pictures are drawn K times their drawings' size, with 8 px of empty
// paper all round (tools/make-assets.mjs). In img/tree-small.png: where the
// tree stands, where its little swing hangs (the top left of
// img/swing-small.png) and how far down that the ropes are tied on.
const K = 1.3;
const FOOT = 150 * K + 8;
const SWING_AT = [23 * K, 104 * K];
const KNOT = 3 * K + 8;
const SHOWN = 0.64; // how much of the picture is on screen; the rest runs off the right edge

export class TreePlace extends Place {
  // load(): the small tree and its swing. push: how hard the swing is going; phase: where in its
  // swing it is.
  async load() {
    [this.pic, this.swing] = await Promise.all([loadPicture('img/tree-small.png'), loadPicture('img/swing-small.png')]);
    this.push = 0; // how hard the swing is going
    this.phase = 0;
    this.last = null;
  }

  // layout(w, h, s): stand the tree at the garden's right end, its foot halfway down the screen
  // (but never so high that its top leaves the screen).
  layout(w, h, s) {
    const { pic } = this;
    const pw = pic.w * s;
    const ph = pic.h * s;
    const ground = Math.max(8 + FOOT * s, h * TREE_LINE);
    this.s = s;
    this.at = { x: Math.round(w - pw * SHOWN), y: Math.round(ground - FOOT * s) };
    this.rect = { x: this.at.x, y: this.at.y, w: pw, h: ph };
  }

  // draw(...): draw the tree, then the swing. While hovered ("hot"), the swing's push grows
  // toward 0.13 (a small swing); otherwise it fades back to 0. phase moves on steadily, and
  // sin(phase) times push gives the swing's lean at this moment, so it swings to and fro with a
  // gently rising and falling strength.

  // The tree stands still. Wanting to go there gives its swing a push; let
  // go, and the swing slows down and stops by itself.
  draw(ctx, t, hot, still) {
    const { pic, swing, s, at } = this;
    ctx.drawImage(pic.canvas, at.x, at.y, pic.w * s, pic.h * s);

    const dt = this.last == null ? 0 : Math.min(0.1, Math.max(0, t - this.last));
    this.last = t;
    // a gentle push: a small swing, about one there-and-back every three seconds
    const want = hot && !still ? 0.13 : 0;
    this.push += (want - this.push) * Math.min(1, dt * (hot ? 1.2 : 0.6));
    if (this.push < 0.002 && !hot) this.push = this.phase = 0;
    this.phase += dt * 2.1;

    ctx.save();
    ctx.translate(at.x + SWING_AT[0] * s, at.y + (SWING_AT[1] + KNOT) * s);
    ctx.transform(1, 0, Math.sin(this.phase) * this.push, 1, 0, 0);
    ctx.drawImage(swing.canvas, 0, Math.round(-KNOT * s), swing.w * s, swing.h * s);
    ctx.restore();
  }
}

// ---------- the gate, from the inside ----------

// Measurements for the small gate picture (made at 0.75 times its drawing's size, G, plus 8
// pixels of margin): the hinge post, the gap, the ground, the stretch of fence to repeat, and the
// foot of the sprout.

// In img/gate-small.png's columns and rows: drawn at G times its drawing's
// size, with the same 8 px of paper (tools/make-assets.mjs draws it so).
const G = 0.75;
const HINGE = 104 * G + 8; // the last fence post, where the gate is hung
const GAP = [150 * G + 8, 182 * G + 8]; // the open way out, between the gate and the far post
const GROUND = 96 * G + 8; // where the posts stand
const RUN = [20 * G + 8, 92 * G + 8]; // the fence is repeated from here to here, off to the left
const SPROUT_FOOT = 60 * G + 8; // the bottom of the stem in img/sprout-small.png

export class GatePlace extends Place {
  async load() {
    [this.drawing, this.arrow] = await Promise.all([loadPicture('img/gate-small.png'), loadPicture('img/sprout-small.png')]);
  }

  // layout(...): put the hinge near the garden's left edge, continue the fence off to the left as
  // far as needed (runLeft in picture.js), stand it 26% of the way down the screen, and make its
  // pressable rectangle run from the hinge to the far post. "foot" is where the sprout grows in
  // the gap.
  layout(w, h, s) {
    const hinge = Math.round(Math.max(w * 0.06, 24 + 12 * s));
    // the fence runs on past the left edge, however wide the screen
    const [cut, turn] = RUN;
    const need = Math.max(0, Math.ceil(hinge / s) - (HINGE - cut) + 8);
    if (!this.pic || this.more < need) {
      this.more = need + 48;
      this.pic = runLeft(this.drawing, cut, turn, this.more);
    }
    const left = this.more - cut; // added columns, less the ones cut off
    // high up at the back, but never off the top of the screen
    const ground = Math.round(Math.max(h * GATE_LINE, 12 + GROUND * s));
    this.s = s;
    this.at = { x: hinge - (left + HINGE) * s, y: ground - GROUND * s };
    // pressable from the gate's hinge to the far post
    this.rect = { x: hinge - 6 * s, y: this.at.y, w: (this.drawing.w - HINGE + 6) * s, h: (GROUND + 8) * s };
    this.foot = { x: Math.round(this.at.x + (left + (GAP[0] + GAP[1]) / 2) * s), y: ground };
  }

  // draw(...): draw the gate; while it's hovered or reached by keyboard, a little sprout comes up
  // in the gap, swaying, like the arrow at the big gate.

  // Wanted, the little sprout comes up in the gap, as it does at the big gate.
  draw(ctx, t, hot, still) {
    const { pic, s, at, arrow } = this;
    ctx.drawImage(pic.canvas, Math.round(at.x), at.y, pic.w * s, pic.h * s);
    if (!hot) return;
    const shear = still ? 0 : Math.sin(t * 0.85) * 0.03 + Math.sin(t * 1.9) * 0.0075;
    ctx.save();
    ctx.translate(this.foot.x, this.foot.y);
    ctx.transform(1, 0, shear, 1, 0, 0);
    ctx.drawImage(arrow.canvas, Math.round((-arrow.w * s) / 2), Math.round(-SPROUT_FOOT * s), arrow.w * s, arrow.h * s);
    ctx.restore();
  }
}
