// WHAT THIS FILE IS: studio.js runs the drawing sheet, the pop up where people spray a flower.
// How drawing works, in short: the sheet holds a grid of numbers (buf), one per pixel, each a
// colour number (0 is empty). Pressing and moving on the paper sprays specks into that grid
// (brush.js); the grid is then turned into colours and shown on the little #paper canvas,
// enlarged with hard edges. Nobody chooses colours or brush sizes: the studio picks them at
// random, for every stroke (or once per flower, as set in dev mode). The same sheet is used to
// draw a new flower and to tend an existing one (it then starts with what's left of that flower).
// When you're done, the drawing goes to main.js: to plant, replant, or keep in the album.
import { ART, toRgbTable } from './config.js';
import { sprayStamp, sprayLine, bufferToImage } from './brush.js';
import { settings, onSettings, randomColor, randomBrush, isStemColor, sprayFringe } from './settings.js';
import { drawStem } from './stems.js';
import { sprayedEdge, paperEdge, randomSeed } from './noise.js';

// The paper is a picture (img/frame.png, 252 by 282 pixels) of a sprayed sheet with ragged edges.
// PAPER says where the square drawing area sits on it, in the picture's own pixels: starting 10
// pixels left of the picture (spilling past its sides), 5 pixels down, and 272 pixels square.
// Where there is no paper, no paint can land.

// The sheet is img/frame.png stretched over .sheet (FRAME_W × FRAME_H of its
// px). The drawing is a square on it, in frame px, as tall as the paper's
// sprayed edge reaches (it spills past the frame's sides, where there is no
// paper and so no paint), so paint can go right up to the paper's edge.
const FRAME_SRC = 'img/frame.png';
const FRAME_W = 252;
const FRAME_H = 282;
const PAPER = { x: -10, y: 5, size: 272 };

// The drawing sheet. Nobody chooses a colour or a brush: they are picked at
// random from the dev-mode lists, once per drawing or anew for every stroke.
export class Studio {
  // The constructor finds the studio's elements in the page (by the ids in index.html), sets the
  // drawing canvas to the drawing grid's size (ART), and prepares: buf, the grid of colour
  // numbers (a Uint8Array is a compact list of small whole numbers, 0 to 255); colors, this
  // drawing's own colour list; history, earlier versions for undo. Then it positions the drawing
  // canvas on the sheet (in percentages, so it scales with the sheet), starts measuring the
  // paper's real edge, and connects the pointer and the buttons.
  constructor({ onPlant, onLeave, onKeep }) {
    this.onPlant = onPlant;
    this.onLeave = onLeave;
    this.onKeep = onKeep;
    this.el = document.getElementById('studio');
    this.paper = document.getElementById('paper');
    this.paper.width = this.paper.height = ART; // (index.html says 144: the grid at fineness 1)
    this.ctx = this.paper.getContext('2d');
    this.img = this.ctx.createImageData(ART, ART);
    this.buf = new Uint8Array(ART * ART);
    this.colors = []; // this drawing's colours; pixel v → colors[v - 1]
    this.history = [];
    this.erasing = false;
    this.flower = null;
    this.dirty = false;

    this.plantBtn = document.getElementById('plant');
    this.keepBtn = document.getElementById('keep');
    this.sheet = this.el.querySelector('.sheet');
    this.eraseBtn = this.el.querySelector('[data-tool="erase"]');

    Object.assign(this.paper.style, {
      left: `${(PAPER.x / FRAME_W) * 100}%`,
      top: `${(PAPER.y / FRAME_H) * 100}%`,
      width: `${(PAPER.size / FRAME_W) * 100}%`,
    });
    this.cover = null; // how much of each art px lies on the paper, once measured
    this.#measurePaper().catch(() => {}); // until then, the generic grainy square

    this.#bindPaper();
    this.#bindButtons();
    this.#applyTools();
    onSettings(() => this.#applyTools());
  }

  // #applyTools(): show only the drawing tools switched on in dev mode.

  // Show only the tools switched on in dev mode (all off by default).
  #applyTools() {
    for (const name of ['erase', 'undo', 'clear']) {
      this.el.querySelector(`[data-tool="${name}"]`).hidden = !settings.tools[name];
    }
    if (!settings.tools.erase && this.erasing) this.#setErasing(false);
  }

  // isOpen: true while the studio is showing. ("get" lets it be read like a plain value:
  // studio.isOpen.)
  get isOpen() {
    return !this.el.hidden;
  }

  // open(flower, pixels): open the sheet. For a new drawing, flower is null and the grid starts
  // empty; for tending, it starts with the flower's remaining pixels and the flower's colours.
  // Every opening gets a fresh stencil (where paint may land, with its own random grainy edge); a
  // new drawing also gets one of the predefined stems; then a first colour and brush are picked
  // at random (when tending, the first colour is one that's still on the flower). The keep (book)
  // button only appears when tending. Finally the sheet is shown.
  open(flower, pixels) {
    this.flower = flower;
    this.buf = pixels ? new Uint8Array(pixels) : new Uint8Array(ART * ART);
    // paint ends where the paper does; every drawing gets its own grain along
    // that edge, so no two edges match
    this.stencil = this.cover ? paperEdge(this.cover, randomSeed()) : sprayedEdge(ART, randomSeed());
    this.colors = flower ? [...flower.colors] : [];
    this.rgb = toRgbTable(this.colors);
    this.history = [];
    this.strokes = 0;
    this.hex = null;
    this.#setErasing(false);
    // a new drawing starts from one of the predefined stems
    if (!flower && settings.stems) {
      drawStem(this.buf, this.#indexOf(settings.stemColor), Math.random, sprayFringe(0.5));
      this.hex = settings.stemColor; // so the first stroke differs from the stem
    }
    this.#clip();
    if (flower) this.#pickColorOnFlower();
    else this.#pickColor();
    this.#pickBrush();
    this.plantBtn.setAttribute('aria-label', flower ? 'replant' : 'plant');
    // only a flower from the garden can be kept in the album
    this.keepBtn.hidden = !flower;
    delete this.keepBtn.dataset.note;
    this.flight?.cancel();
    this.el.inert = false;
    this.el.classList.remove('flying');
    this.el.hidden = false;
    this.#render();
  }

  // close(): hide the sheet and forget the flower.
  close() {
    this.el.hidden = true;
    this.flower = null;
  }

  // #indexOf(hex): find a colour's number in this drawing's colour list, adding it if it's new.
  // Numbers start at 1, because 0 means empty.

  // Pixel value for a colour, adding it to this drawing's colours if new.
  #indexOf(hex) {
    let idx = this.colors.indexOf(hex);
    if (idx < 0) {
      this.colors.push(hex);
      this.rgb = toRgbTable(this.colors);
      idx = this.colors.length - 1;
    }
    return idx + 1;
  }

  // #pickColor(): a random colour, never the one just used.

  // Draw a fresh colour from the hat (never the one just used).
  #pickColor() {
    this.hex = randomColor(this.hex);
    this.value = this.#indexOf(this.hex);
  }

  // Tending a flower: the first stroke carries on in one of the colours still
  // on it (not ones that have withered away), so a blue flower with a green
  // stem starts with blue (the stem's colour is kept for the stem).
  #pickColorOnFlower() {
    const present = [...new Set(this.buf)].filter((v) => v && !isStemColor(this.colors[v - 1]));
    if (!present.length) return this.#pickColor();
    this.value = present[Math.floor(Math.random() * present.length)];
    this.hex = this.colors[this.value - 1];
  }

  // #pickBrush(): a random brush: its radius and how far its spray scatters.
  #pickBrush() {
    ({ r: this.radius, range: this.sprayRange } = randomBrush());
  }

  // ---------- ui ----------

  // #setErasing(on): switch the eraser on or off. aria-pressed tells screen readers (and the
  // stylesheet, which underlines it) whether it's on.
  #setErasing(on) {
    this.erasing = on;
    this.eraseBtn.setAttribute('aria-pressed', String(on));
  }

  // #bindButtons(): connect each button to what it does. Keyboard shortcuts: Escape leaves, Ctrl
  // or Cmd with Z undoes (if undo is switched on), E switches the eraser (if it's switched on).
  // Keys typed into the dev panel are ignored.
  #bindButtons() {
    this.eraseBtn.addEventListener('click', () => this.#setErasing(!this.erasing));
    this.el.querySelector('[data-tool="undo"]').addEventListener('click', () => this.#undo());
    this.el.querySelector('[data-tool="clear"]').addEventListener('click', () => {
      this.#snapshot();
      this.buf.fill(0);
      this.#render();
    });
    document.getElementById('leave').addEventListener('click', () => this.#leave());
    this.plantBtn.addEventListener('click', () => this.#plant());
    this.keepBtn.addEventListener('click', () => this.#keep());

    window.addEventListener('keydown', (e) => {
      if (!this.isOpen || this.el.inert || e.target.closest?.('#dev')) return;
      if (e.key === 'Escape') this.#leave();
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (settings.tools.undo) this.#undo();
      } else if (e.key === 'e' && settings.tools.erase) this.#setErasing(!this.erasing);
    });
  }

  // #leave(): close the sheet and tell main.js (which restarts a tended flower's clock).
  #leave() {
    const f = this.flower;
    this.close();
    this.onLeave(f);
  }

  // #compact(): tidy the colour list before handing the drawing over. Some strokes may have been
  // sprayed over completely, leaving colours that no pixel uses any more. Only the colours
  // actually in use are kept, renumbered 1, 2, 3..., and the pixels are renumbered to match.

  // Drop colours that ended up unused and renumber the pixels to match.
  #compact() {
    const used = new Set(this.buf);
    used.delete(0);
    const keep = [...used].sort((a, b) => a - b);
    const remap = new Uint8Array(256);
    keep.forEach((v, k) => (remap[v] = k + 1));
    const pixels = this.buf.map((v) => remap[v]);
    return { pixels, colors: keep.map((v) => this.colors[v - 1]) };
  }

  // #plant(): the shovel. Tidy the drawing, close the sheet, and hand it to main.js (onPlant),
  // along with the flower being tended, if any.
  #plant() {
    const f = this.flower;
    const { pixels, colors } = this.#compact();
    this.close();
    this.onPlant(pixels, colors, f);
  }

  // #keep(): the book. Give the drawing to the album (through main.js). If the browser refused to
  // store it, say "album full". Otherwise lock the sheet, play the flight into the album icon,
  // then leave.

  // Put what's on the paper into the album. The flower is picked: it leaves
  // the garden and lives on only in the album.
  #keep() {
    const { pixels, colors } = this.#compact();
    if (!this.onKeep(pixels, colors, this.flower)) {
      this.keepBtn.dataset.note = 'album full'; // the browser refused to store more
      return;
    }
    this.el.inert = true; // nothing to press while it flies
    this.el.classList.add('flying');
    this.#flyInto(document.getElementById('album-open'), () => this.#leave());
  }

  // #flyInto(target, done): measures where the sheet and the album icon are on screen, then uses
  // the browser's animation feature (element.animate) to move the sheet there in 0.52 seconds
  // while shrinking it to 6%, tilting it and fading it. The cubic-bezier numbers describe the
  // speed curve: slow at first, then faster, like something being sucked in. Skipped for visitors
  // who asked for reduced motion.

  // The sheet shrinks away into the album word.
  #flyInto(target, done) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
    const a = this.sheet.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + b.height / 2 - (a.top + a.height / 2);
    this.flight = this.sheet.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.06) rotate(-14deg)`, opacity: 0.5 },
      ],
      { duration: 520, easing: 'cubic-bezier(.55,0,.75,.2)', fill: 'forwards' },
    );
    this.flight.onfinish = done;
  }

  // #snapshot(): keep a copy of the grid before each stroke, for undo (only the last 40).
  // #undo(): go back to the latest copy.
  #snapshot() {
    this.history.push(new Uint8Array(this.buf));
    if (this.history.length > 40) this.history.shift();
  }

  #undo() {
    const prev = this.history.pop();
    if (!prev) return;
    this.buf = prev;
    this.#render();
  }

  // ---------- drawing ----------

  // #measurePaper(): load frame.png, draw it onto an invisible canvas and read how opaque each of
  // its pixels is (its "alpha"). For every pixel of the drawing grid it looks at 16 points inside
  // it (4 by 4) and counts how many land on paper (more than half opaque). The result, "cover",
  // is a number from 0 to 1 per pixel, which paperEdge (noise.js) turns into the stencil. "await
  // im.decode()" waits until the picture has loaded.

  // Read the frame's alpha and work out, for every art px, how much of it
  // lies on the paper (4×4 samples each), so the stencil can follow its edge.
  async #measurePaper() {
    const im = new Image();
    im.src = FRAME_SRC;
    await im.decode();
    const w = im.naturalWidth;
    const h = im.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(im, 0, 0);
    const alpha = ctx.getImageData(0, 0, w, h).data;
    // frame px per art px, in case frame.png is ever saved at another size
    const kx = (PAPER.size / ART) * (w / FRAME_W);
    const ky = (PAPER.size / ART) * (h / FRAME_H);
    const ox = PAPER.x * (w / FRAME_W);
    const oy = PAPER.y * (h / FRAME_H);
    const N = 4;
    const cover = new Float32Array(ART * ART);
    for (let y = 0; y < ART; y++) {
      for (let x = 0; x < ART; x++) {
        let on = 0;
        for (let sy = 0; sy < N; sy++) {
          const fy = Math.floor(oy + (y + (sy + 0.5) / N) * ky);
          if (fy < 0 || fy >= h) continue;
          for (let sx = 0; sx < N; sx++) {
            const fx = Math.floor(ox + (x + (sx + 0.5) / N) * kx);
            if (fx >= 0 && fx < w && alpha[(fy * w + fx) * 4 + 3] > 127) on++;
          }
        }
        cover[y * ART + x] = on / (N * N);
      }
    }
    this.cover = cover;
  }

  // #clip(): erase any paint that landed outside the stencil.

  // Paint only lands where the stencil allows: the edge dissolves into grain.
  #clip() {
    const { buf, stencil } = this;
    for (let i = 0; i < buf.length; i++) if (!stencil[i]) buf[i] = 0;
  }

  // #toArt(e): turn a pointer position on screen into a position on the drawing grid: measure
  // where the drawing canvas is on screen and how big it is, then scale.
  #toArt(e) {
    const r = this.paper.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * ART - 0.5, ((e.clientY - r.top) / r.height) * ART - 0.5];
  }

  // #radius(e): the brush radius at this moment: 40% bigger when erasing; with a pen, pressing
  // harder makes it bigger (from 45% up to 155%).
  #radius(e) {
    const base = this.radius * (this.erasing ? 1.4 : 1);
    return e.pointerType === 'pen' && e.pressure > 0 ? base * (0.45 + e.pressure * 1.1) : base;
  }

  // #bindPaper(): the drawing itself. "last" remembers the previous point of the current stroke
  // (null when not drawing).
  #bindPaper() {
    let last = null;
    const p = this.paper;

    // PRESS: start a stroke. Every stroke after the first gets a new random colour (and maybe
    // brush). Keep a copy for undo, spray one puff where the pointer is, keep the paint inside
    // the stencil, and show the result. preventDefault stops the browser from doing something
    // else instead, such as scrolling or selecting text.
    p.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { p.setPointerCapture(e.pointerId); } catch {}
      if (!this.erasing) {
        // the first stroke uses what was picked on opening; later ones may re-pick
        if (this.strokes > 0 && settings.colorPer === 'stroke') this.#pickColor();
        if (this.strokes > 0 && settings.brushPer === 'stroke') this.#pickBrush();
        this.strokes++;
      }
      this.#snapshot();
      last = this.#toArt(e);
      sprayStamp(this.buf, ART, last[0], last[1], this.#radius(e), this.erasing ? 0 : this.value, Math.random, sprayFringe(this.sprayRange));
      this.#clip();
      this.#render();
    });

    // MOVE: while drawing, spray a line from the last point to the new one. getCoalescedEvents
    // gives every position the pointer passed through since the last event (browsers report
    // movement in batches), so fast strokes stay smooth curves instead of straight segments.
    p.addEventListener('pointermove', (e) => {
      if (!last) return;
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      const fringe = sprayFringe(this.sprayRange);
      for (const ev of events.length ? events : [e]) {
        const pt = this.#toArt(ev);
        sprayLine(this.buf, ART, last[0], last[1], pt[0], pt[1], this.#radius(ev), this.erasing ? 0 : this.value, Math.random, fringe);
        last = pt;
      }
      this.#clip();
      this.#render();
    });

    // RELEASE: the stroke is over.
    const end = () => { last = null; };
    p.addEventListener('pointerup', end);
    p.addEventListener('pointercancel', end);
  }

  // #render(): show the grid on the drawing canvas. It goes through requestAnimationFrame so that
  // however many paint events arrive between two screen refreshes, the picture is redrawn at most
  // once per refresh ("dirty" marks that a redraw is already booked). It also updates the
  // buttons: plant stays greyed out until a new drawing has at least one stroke of its own, and
  // keep is greyed out for an empty sheet.
  #render() {
    if (this.dirty) return;
    this.dirty = true;
    requestAnimationFrame(() => {
      this.dirty = false;
      bufferToImage(this.buf, this.img, this.rgb);
      this.ctx.putImageData(this.img, 0, 0);
      const empty = !this.buf.some((v) => v);
      // a new flower needs at least one stroke of its own (the stem alone isn't one);
      // an existing one may be cleared away entirely
      this.plantBtn.disabled = !this.flower && (empty || this.strokes === 0);
      this.keepBtn.disabled = empty;
    });
  }
}
