// WHAT THIS FILE IS: flower.js describes a single flower: what it remembers about itself and,
// above all, how it withers. This is the heart of the piece's idea that nothing lasts.
//
// HOW WITHERING WORKS, THE BIG IDEA: every pixel of a flower gets a secret number between 0 and
// 1, its "wither value", generated from the flower's seed (see makeWitherField in noise.js).
// These numbers aren't scattered pixel by pixel like TV static: neighbouring pixels have similar
// numbers, in blotchy patches, the way rust or mould spreads. As time passes, a "wither level"
// rises from 0 to 1, and every pixel whose secret number is below the level disappears. So the
// flower erodes in organic patches, grain by grain, and at level 1 nothing is left. Because the
// level depends only on the time since the flower was last tended, the withering picks up exactly
// where it was after a reload, and looks the same on every visitor's screen.
import { ART, DETAIL, DRY_BAND, DUST, ASH, LEGACY_PALETTE, toRgbTable, toNeon } from "./config.js";
import { settings, lifespanMs, isStemColor } from "./settings.js";
import { makeWitherField, makeDissolveField, randomSeed } from './noise.js';
import { growStem } from './stems.js';

// mix(a, b, t): blend two colours. t = 0 gives colour a, t = 1 gives colour b, 0.5 lands halfway.
// Red, green and blue are each blended separately.
const mix = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

// paintWithered(...) is the actual painter. It turns a grid of colour numbers into real coloured
// pixels, as they look at wither level w. For every pixel: if it's empty, or its wither value is
// at or below the level, it becomes transparent (gone). Otherwise it's painted in its colour,
// faded slightly toward dust the further the withering has got. And if its wither value is only
// just above the level (inside the "drying edge"), some of its grains turn dry brown or pale ash,
// so the erosion gets a crumbly fringe. "d" is the picture's raw pixel data, four numbers per
// pixel (red, green, blue, opacity), which is why j steps by 4 while i steps by 1.

// Paint a palette drawing into RGBA data as it looks at wither level w (0..1):
// gone where its field has dropped below w, a grainy drying edge in front of
// that, and everything left fading toward dust. Flowers use it, and so does
// the gate on the way in. With `stem` ({ mask, w }), the pixels in its mask
// are painted at its own level instead.
export function paintWithered(d, pixels, rgb, { field, grainA, grainB }, w, stem = null) {
  // dry: every colour mixed 62% toward dust, for dried grains. look(w): every colour faded a
  // little toward dust, more as w grows (Math.pow(w, 1.4) makes the fading start slowly and then
  // speed up). "main" is for the bloom; "other" is for the stem pixels, which can be at a
  // different level.
  const dry = rgb.map((c) => c && mix(c, DUST, 0.62));
  const look = (w) => ({ w, live: rgb.map((c) => c && mix(c, DUST, Math.pow(w, 1.4) * 0.45)) });
  const main = look(w);
  const other = stem ? look(stem.w) : main;

  for (let i = 0, j = 0; i < pixels.length; i++, j += 4) {
    const v = pixels[i];
    const f = field[i];
    const { w, live } = stem && stem.mask[i] ? other : main;
    if (!v || f <= w) {
      d[j + 3] = 0;
      continue;
    }
    let c = live[v];
    // The drying edge widens as the withering gets going, up to DRY_BAND: at
    // full width from the start, a fresh flower would show dry grains (about
    // 4% of it) the moment it began to wither, a split second after planting.
    const band = Math.min(DRY_BAND, w);
    // t says how deep into the drying edge this pixel sits (0 right at the erosion, 1 at the
    // edge's far side). Each pixel has its own random grainA number: if that's bigger than t, the
    // grain dries. So right next to the erosion most grains are dry, further off only a few. A
    // second random number (grainB) decides which kind: about 40% turn to ash, the rest to dust.
    if (w > 0 && f < w + band) {
      // inside the drying edge: the closer to the erosion, the more grains turn
      const t = (f - w) / band;
      if (grainA[i] > t) c = grainB[i] < 0.4 ? ASH : dry[v];
    }
    // Write the final colour into the picture data: red, green, blue, and 255 for fully opaque.
    d[j] = c[0];
    d[j + 1] = c[1];
    d[j + 2] = c[2];
    d[j + 3] = 255;
  }
}

// newRev(): a random 8 character tag such as "k3j9x0qa" (a random number written in base 36,
// which uses digits and letters).
const newRev = () => Math.random().toString(36).slice(2, 10);

// THE FLOWER CLASS: the blueprint for every flower. A "class" bundles a flower's data (position,
// drawing, colours, clock) with the things it can do (wither, be tended, tell whether a click hit
// it). Inside, "this" means "this particular flower". Names beginning with # (like #rebuild) are
// private: only the flower itself can use them.
export class Flower {
  // The constructor runs once, when a flower is created with "new Flower({...})". It receives the
  // flower's details, and anything missing gets a fresh value ("||" and "??" both mean "or, if
  // that's missing, this"):
  // - id: a random unique name; rev: a random version tag;
  // - nx, ny: where it stands, as fractions of the garden's width and of the planting strip's
  //   height;
  // - seed: the number its whole pattern of withering grows from;
  // - tendedAt: when its withering clock started (now, for a new flower). Times are counted in
  //   milliseconds since 1 January 1970, the usual way computers keep time;
  // - colors and pixels: its drawing.
  constructor({ id, rev, nx, ny, seed, tendedAt, pixels, colors }) {
    this.id = id || Math.random().toString(36).slice(2, 10);
    this.rev = rev || newRev();
    this.nx = nx;
    this.ny = ny;
    this.seed = seed ?? randomSeed();
    this.tendedAt = tendedAt ?? Date.now();
    // pixel value v is drawn in colors[v - 1]; each flower keeps its own
    this.colors = toNeon(colors && colors.length ? colors : LEGACY_PALETTE);
    this.pixels = pixels;
    // pausedAt: while someone tends the flower in the studio, the moment its clock was paused
    // (null when it isn't paused). phase: a random starting point for its gentle swaying, so the
    // flowers don't all sway in step.
    this.pausedAt = null;
    this.phase = Math.random() * Math.PI * 2;

    // Each flower has its own small invisible canvas, exactly as many pixels as its drawing grid.
    // Its withered look is painted onto this little canvas, and the garden then copies it,
    // enlarged, onto the big garden canvas.
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = ART;
    this.ctx = this.canvas.getContext('2d');
    this.img = this.ctx.createImageData(ART, ART);

    this.#rebuild();
  }

  // #rebuild(): prepare (again) everything that follows from the drawing and the seed: the colour
  // lookup table, the wither field (every pixel's secret number, plus two grain numbers for the
  // drying edge; makeWitherField in noise.js), the flower's outline box (#measure) and its stem
  // (#grow). The -1 values mean "nothing painted yet", so the next update is sure to paint.
  #rebuild() {
    this.rgb = toRgbTable(this.colors);
    Object.assign(this, makeWitherField(ART, this.seed, DETAIL));
    this.level = -1;
    this.bloomGone = -1;
    this.stemGone = -1;
    this.stemLevel = -1;
    this.extLevel = -1;
    this.#measure();
    this.#grow();
  }

  // In short: pixels in the stem colour count as "stem", everything else as "bloom". They wither
  // on two clocks: first the bloom, then the stem.

  // Which pixels are stem goes by colour: everything in the stem's colour,
  // wherever it was drawn, withers on the stem's own clock (stemGoneAt);
  // everything else is bloom. A drawing all in that colour (some of the old
  // ones) has nothing to tell apart and withers as one.
  //
  // In the garden a stem drawn off the bottom of the paper also grows on below
  // it (see growStem). That part is never stored or shown on the sheet: it
  // comes from the drawing and the seed, and withers with the stem.
  #grow() {
    // v: the pixel number of the stem colour (0 if the flower doesn't use it). mixed: true only
    // if the flower has both stem pixels and other pixels. stemMask: a grid with 1 wherever
    // there's stem and 0 elsewhere.
    const v = this.colors.findIndex(isStemColor) + 1;
    const mixed = v > 0 && this.pixels.some((p) => p === v) && this.pixels.some((p) => p && p !== v);
    this.stemMask = mixed ? this.pixels.map((p) => (p === v ? 1 : 0)) : null;
    // THE TRICK THAT KEEPS WITHERING EVEN: gather the wither values of all bloom pixels into one
    // list, those of all stem pixels into another, and sort each from small to large. Later, to
    // make exactly 30% of the bloom vanish, just look 30% of the way along its sorted list: that
    // value is the level to use (see #cut). So 30% of the time always takes 30% of the pixels,
    // whatever the drawing looks like.

    // the bloom's and the stem's pixels by when they go (see #cut)
    const bloom = [], drawn = [];
    for (let i = 0; i < this.pixels.length; i++) {
      if (this.pixels[i]) (this.stemMask?.[i] ? drawn : bloom).push(this.field[i]);
    }
    this.bloomCuts = Float32Array.from(bloom).sort();
    this.stemCuts = Float32Array.from(drawn).sort();
    // growStem (stems.js) works out whether the drawing has a stem running off the bottom of the
    // paper, and if so continues it a little way into the ground. "lift" is how much higher the
    // flower stands on it. The grown part gets its own small canvas and its own pattern of decay
    // (makeDissolveField), and withers along with the stem.
    const stem = growStem(this.pixels, this.seed, mixed ? v : 0);
    this.lift = stem ? stem.lift : 0;
    this.stem = null;
    if (!stem) return;
    const canvas = document.createElement('canvas');
    canvas.width = ART;
    canvas.height = stem.h;
    const ctx = canvas.getContext('2d');
    const decay = makeDissolveField(ART, stem.h, (this.seed + 1) >>> 0, DETAIL);
    this.stem = {
      ...stem,
      ...decay,
      cuts: Float32Array.from(stem.pixels.reduce((a, p, i) => (p && a.push(decay.field[i]), a), [])).sort(),
      top: this.box.bottom + this.lift - stem.h, // its first row, in the drawing's rows
      canvas,
      ctx,
      img: ctx.createImageData(ART, stem.h),
    };
  }

  // #measure(): find the smallest rectangle around every painted pixel (the "bounding box") by
  // going through all rows (y) and columns (x) and remembering the smallest and largest positions
  // that have paint. The box's bottom is where the flower stands on the ground and cx is its
  // middle, so the garden knows where to put it.

  // Bounding box of the drawing, used to stand it on the ground.
  #measure() {
    let minX = ART, minY = ART, maxX = -1, maxY = -1;
    for (let y = 0; y < ART; y++) {
      for (let x = 0; x < ART; x++) {
        if (!this.pixels[y * ART + x]) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) { minX = minY = 0; maxX = maxY = ART - 1; }
    this.box = { minX, minY, maxX, maxY, cx: (minX + maxX + 1) / 2, bottom: maxY + 1 };
  }

  // bloomGoneAt(now) answers "what share of the bloom is gone right now?", from 0 (none) to 1
  // (all of it). In the slow phase the share grows steadily from 0 to 0.9 over the lifespan less
  // a few seconds ("slow"). In the fast phase the last 0.1 vanishes within "fast" milliseconds.
  // With the defaults, after 5 minutes about 45% is gone.

  // How much of the bloom is gone, 0..1 of its pixels. It withers slowly for
  // most of its lifespan; the last settings.fastAt of it goes quickly, in
  // settings.fastMs. Only depends on time, so it picks up where it was after
  // a reload.
  bloomGoneAt(now) {
    const age = this.#age(now);
    if (age <= 0) return 0;
    const { slow, fast } = this.#timing();
    const last = settings.fastAt;
    if (age < slow) return ((1 - last) * age) / slow;
    return Math.min(1, 1 - last + (last * (age - slow)) / fast);
  }

  // stemGoneAt(now): the stem waits until the whole lifespan has passed (the petals are gone),
  // then disappears over stemMs milliseconds.

  // How much of the stem is gone, 0..1: none of it while there are petals
  // left, then all of it in settings.stemMs once they are gone.
  stemGoneAt(now) {
    const age = this.#age(now) - lifespanMs();
    return Math.min(1, Math.max(0, age / Math.max(1, this.#timing().stem)));
  }

  // #age(now): how long the flower has been withering, in milliseconds: now (or the moment it was
  // paused) minus when its clock started.
  #age(now) {
    return (this.pausedAt ?? now) - this.tendedAt;
  }

  // #timing(): the length of the slow phase, the fast phase and the stem phase, in milliseconds.
  // The fast phase is never more than a quarter of the whole lifespan.
  #timing() {
    const life = lifespanMs();
    // very short dev lifespans still wither slowly first
    const fast = Math.min(settings.fastMs, life * 0.25);
    return { slow: life - fast, fast, stem: settings.stemMs };
  }

  // #cut(sorted, gone) uses the sorted lists described above. To make the share "gone" vanish,
  // take the value that far along the list: every pixel whose wither value is at or below it
  // disappears. 0 gone gives level 0 (nothing disappears); 1 gives level 1 (everything does).

  // The wither level that takes away `gone` (0..1) of the pixels whose field
  // values are `sorted`: a pixel is gone once the level reaches its value.
  static #cut(sorted, gone) {
    if (gone <= 0) return 0;
    if (gone >= 1 || !sorted.length) return 1;
    return sorted[Math.ceil(gone * sorted.length) - 1];
  }

  // #levels(bloom, stem): the three wither levels to paint with: one for the bloom, one for the
  // stem drawn in the stem colour, and one for the grown stem below the paper. A flower without a
  // separate stem colour has everything follow the bloom's clock.

  // The levels the bloom, the drawn stem and the grown stem are painted at,
  // for how much of the bloom and of the stem is gone. Without a stem of its
  // own colour, a flower's grown stem goes with the bloom.
  #levels(bloom, stem) {
    const ext = this.stem?.cuts;
    if (!this.stemMask) return [Flower.#cut(this.bloomCuts, bloom), 1, ext ? Flower.#cut(ext, bloom) : 1];
    return [Flower.#cut(this.bloomCuts, bloom), Flower.#cut(this.stemCuts, stem), ext ? Flower.#cut(ext, stem) : 1];
  }

  // canTend(now): a flower can only be opened and redrawn while some of its bloom remains.
  // isGone(now): it's gone for good once the bloom and (if it has one) the stem have fully
  // withered; the garden then removes it.

  // Can it still be opened and redrawn? Not once its petals are gone and the
  // stem has begun to go.
  canTend(now) {
    return this.bloomGoneAt(now) < 1;
  }

  isGone(now) {
    return this.bloomGoneAt(now) >= 1 && (!this.stemMask || this.stemGoneAt(now) >= 1);
  }

  // update(now) is called by the garden for every flower on every frame, about 60 times a second.
  // Repainting 82,944 pixels that often would be slow, so it first rounds the withered shares (to
  // steps of 1/2000 for the bloom and 1/600 for the stem) and only repaints when they've actually
  // changed since last time.

  // Repaint the sprite only when what is gone has visibly moved.
  update(now) {
    const bloom = Math.round(this.bloomGoneAt(now) * 2000) / 2000;
    const stem = this.stemMask ? Math.round(this.stemGoneAt(now) * 600) / 600 : 0;
    if (bloom === this.bloomGone && stem === this.stemGone) return;
    this.bloomGone = bloom;
    this.stemGone = stem;
    [this.level, this.stemLevel, this.extLevel] = this.#levels(bloom, stem);
    this.#paint();
  }

  // #paint(): paint the drawing at its current levels into the flower's little canvas
  // (putImageData copies raw pixel data onto a canvas), and the grown stem into its own canvas.
  #paint() {
    const st = this.stem;
    paintWithered(this.img.data, this.pixels, this.rgb, this, this.level, this.stemMask && { mask: this.stemMask, w: this.stemLevel });
    this.ctx.putImageData(this.img, 0, 0);
    if (st) {
      paintWithered(st.img.data, st.pixels, this.rgb, st, this.extLevel);
      st.ctx.putImageData(st.img, 0, 0);
    }
  }

  // remaining(now): a copy of the drawing holding only the pixels that haven't withered yet.
  // That's what the studio shows when you open a flower to tend it: you draw into what's left.

  // What is still standing right now (for tending in the studio).
  remaining(now) {
    const [w, sw] = this.#levels(this.bloomGoneAt(now), this.stemMask ? this.stemGoneAt(now) : 0);
    const mask = this.stemMask;
    const out = new Uint8Array(this.pixels.length);
    for (let i = 0; i < out.length; i++) {
      if (this.pixels[i] && this.field[i] > (mask?.[i] ? sw : w)) out[i] = this.pixels[i];
    }
    return out;
  }

  // pause and resume: when the studio opens a flower, its clock is paused. When the studio
  // closes, the clock's start is pushed forward by however long the pause lasted, so the time
  // spent tending doesn't count toward withering.
  pause(now) {
    if (this.pausedAt == null) this.pausedAt = now;
  }

  resume(now) {
    if (this.pausedAt == null) return;
    this.tendedAt += now - this.pausedAt;
    this.pausedAt = null;
  }

  // tend(...): a redrawn flower gets its new drawing, a fresh clock (it starts withering again
  // from zero), a new seed (so this time it withers in a different pattern) and a new version
  // tag, so other visitors' gardens know it changed.

  // Someone redrew it: new body, fresh life, new pattern of decay.
  tend(pixels, colors, now) {
    this.pixels = pixels;
    this.colors = colors;
    this.tendedAt = now;
    this.pausedAt = null;
    this.seed = randomSeed();
    this.rev = newRev();
    this.#rebuild();
  }

  // replace(...): the same, but for a version that came from the room, made by somebody else.

  // Someone elsewhere redrew it: take their version as it is.
  replace({ rev, pixels, colors, seed, tendedAt }) {
    this.rev = rev;
    this.pixels = pixels;
    this.colors = toNeon(colors.length ? colors : LEGACY_PALETTE);
    this.seed = seed;
    this.tendedAt = tendedAt;
    this.#rebuild();
  }

  // hitTest(lx, ly): "is there a living pixel near this point?", used to find which flower is
  // under the pointer. It checks a small square around the point (R pixels each way, so thin
  // flowers are still easy to grab) and answers true if any pixel there is painted and not yet
  // withered, on the drawing itself or on its grown stem. Withered holes don't count, so you can
  // reach through a gap in one flower to the one behind it.

  // (lx, ly) in the drawing's px; rows past its bottom are the grown stem.
  hitTest(lx, ly) {
    const ix = Math.floor(lx);
    const iy = Math.floor(ly);
    const st = this.stem;
    const R = Math.round(4 * DETAIL);
    for (let dy = -R; dy <= R; dy++) {
      const y = iy + dy;
      for (let dx = -R; dx <= R; dx++) {
        const x = ix + dx;
        if (x < 0 || x >= ART) continue;
        if (y >= 0 && y < ART) {
          const i = y * ART + x;
          if (this.pixels[i] && this.field[i] > (this.stemMask?.[i] ? this.stemLevel : this.level)) return true;
        }
        const sy = y - (st ? st.top : 0);
        if (st && sy >= 0 && sy < st.h) {
          const i = sy * ART + x;
          if (st.pixels[i] && st.field[i] > this.extLevel) return true;
        }
      }
    }
    return false;
  }
}
