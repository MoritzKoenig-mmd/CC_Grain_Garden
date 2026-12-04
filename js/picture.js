// WHAT THIS FILE IS: picture.js turns ordinary image files (the gate, the fence, the tree, the
// swing...) into the same kind of "palette drawing" as a flower, a grid of colour numbers, so
// they can wither away and grow back using exactly the same code. It also has the tools that make
// the fence endlessly long.

// Sprayed pictures from image files (the gate, the tree, ...), kept as palette
// drawings like the flowers so they can wither and grow back the same way.

import { toRgbTable } from './config.js';
import { paintWithered } from './flower.js';
import { bufferToImage } from './brush.js';
import { makeDissolveField, randomSeed } from './noise.js';

// A palette drawing of any size that can be painted at any wither level.
export class Picture {
  // A Picture holds its grid of pixels, its size, its colours and its own small canvas, and
  // starts by painting itself there whole.
  constructor(pixels, w, h, colors) {
    Object.assign(this, { pixels, w, h, colors, rgb: toRgbTable(colors), decay: null, level: -1 });
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    this.img = this.ctx.createImageData(w, h);
    this.paint(0);
  }

  // Work out its pattern of decay ahead of time.
  prepare() {
    this.decay ??= makeDissolveField(this.w, this.h, randomSeed());
  }

  // Forget the pattern, so next time it withers some other way.
  reseed() {
    this.decay = null;
  }

  // paint(level): repaint at a wither level (0 whole, 1 gone), only if the level changed. Whole
  // is a straight copy (bufferToImage); otherwise paintWithered from flower.js does the
  // withering.
  paint(level) {
    if (level === this.level) return;
    this.level = level;
    if (level <= 0) {
      bufferToImage(this.pixels, this.img, this.rgb);
    } else {
      this.prepare();
      paintWithered(this.img.data, this.pixels, this.rgb, this.decay, level);
    }
    this.ctx.putImageData(this.img, 0, 0);
  }

  // box: the bounding box, worked out the first time it's asked for and then remembered (_box).

  // Bounding box of what's drawn: [x0, y0, x1, y1] in its own pixels.
  get box() {
    if (this._box) return this._box;
    const { w, h, pixels } = this;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let i = 0; i < pixels.length; i++) {
      if (!pixels[i]) continue;
      const x = i % w;
      const y = (i / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return (this._box = x1 < 0 ? [0, 0, w - 1, h - 1] : [x0, y0, x1, y1]);
  }
}

// loadPicture(src): load the image, draw it onto an invisible canvas and read its pixels. Each
// mostly opaque pixel gets a colour number: the first time a colour turns up it's added to the
// list, after that its number is reused (up to 255 colours; the sprayed pictures only use a few).
// Mostly transparent pixels stay 0, empty.

// An image file turned into a palette drawing: every solid colour gets a number.
export async function loadPicture(src) {
  const im = new Image();
  im.src = src;
  await im.decode();
  const w = im.naturalWidth;
  const h = im.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(im, 0, 0);
  const d = ctx.getImageData(0, 0, w, h).data;
  const pixels = new Uint8Array(w * h);
  const colors = [];
  for (let i = 0, j = 0; i < pixels.length; i++, j += 4) {
    if (d[j + 3] < 128) continue;
    const hex = '#' + ((d[j] << 16) | (d[j + 1] << 8) | d[j + 2]).toString(16).padStart(6, '0');
    let v = colors.indexOf(hex) + 1;
    if (!v) v = colors.length < 255 ? colors.push(hex) : 255;
    pixels[i] = v;
  }
  return new Picture(pixels, w, h, colors);
}

// copyColumns(pic, cols): build a new picture from a list of column numbers of an existing one,
// in that order (columns may repeat). This is how the fence is made longer.

// A new picture made of the given columns of another, in that order.
export function copyColumns(pic, cols) {
  const { w, h, pixels } = pic;
  const W = cols.length;
  const out = new Uint8Array(W * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < W; x++) out[y * W + x] = pixels[y * w + cols[x]];
  }
  return new Picture(out, W, h, pic.colors);
}

// bounce(a, b, n): n column numbers going a, a+1 ... up to b, then back b, b-1 ... down to a, and
// so on. Going back and forth like this mirrors every other copy, so each seam meets its own
// mirror image and the rails run on without a break.

// n column numbers walking from a to b, back to a, and so on.
export function bounce(a, b, n) {
  const len = Math.abs(b - a) + 1;
  const dir = Math.sign(b - a);
  return Array.from({ length: n }, (_, d) => {
    const m = d % (2 * len);
    return m < len ? a + dir * m : b - dir * (m - len);
  });
}

// runLeft: the bounce columns in reverse order (so they extend to the left), followed by the
// drawing from the cut onward. runRight: the drawing up to the cut, followed by the bounce
// columns.

// A fence drawn up to column `cut` and going on to the left: the stretch from
// `cut` to `turn` (halfway between two posts each) is repeated `more` columns
// out, every other copy mirrored so each seam meets itself and the rails run
// on unbroken. The drawn end of the fence left of the cut is left out.
export function runLeft(pic, cut, turn, more) {
  const cols = bounce(cut, turn, more).reverse();
  for (let x = cut; x < pic.w; x++) cols.push(x);
  return copyColumns(pic, cols);
}

// The same, going on to the right of column `cut`.
export function runRight(pic, cut, turn, more) {
  const cols = [];
  for (let x = 0; x <= cut; x++) cols.push(x);
  cols.push(...bounce(cut, turn, more));
  return copyColumns(pic, cols);
}
