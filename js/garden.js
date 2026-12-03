import { ART, DETAIL, artScale, WORLD_ASPECT } from './config.js';
import { Flower } from './flower.js';
import { settings } from "./settings.js";
import { smoothDamp } from './bee.js';

const CARRY_GLIDE_S = 0.12; // how long a flower someone else carries takes to catch up with their hand
const DROP_WAIT_MS = 2000; // after they let go, how long it waits for where they put it down
const FLING_DECAY = 4; // how quickly a flung garden slows down (1/s)
const EDGE = 56; // carrying a flower this close to the screen's edge scrolls the garden that way
const EDGE_SPEED = 700; // at most this fast (px/s), right at the edge

// The garden is as tall as the screen and WORLD_ASPECT times as wide (but at
// least as wide as the screen), the same shape everywhere: on a narrow screen
// it scrolls sideways (swipe or drag the ground, or the wheel). Flowers are
// placed by fractions of it so they keep their spots when it resizes. At the
// back of it stand the places it leads to (places.js), behind the flowers.
//
// Everything is laid out in the garden's own px (this.w × this.h); the screen
// shows this.vw of it from this.view on.
export class Garden {
  // onChange(kind, flowers): 'plant', 'move', 'remove' or 'gone' (withered away)
  constructor(canvas, { onTend, onChange }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onTend = onTend;
    this.onChange = onChange;
    this.flowers = [];
    this.hovered = null;
    this.places = [];
    this.hotPlace = null; // the place the pointer is over
    this.active = true;
    this.view = 0; // how far it's scrolled: the garden's x at the screen's left edge
    this.fling = 0; // how fast it's still sliding after a swipe (px/s)
    this.press = null; // the current press: one flower, place or swipe, one pointer
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.#bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    requestAnimationFrame((t) => this.#frame(t));
  }

  // ---------- layout ----------

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    // keep looking at the same part of it; at first, the left end, where the
    // fence and the gate you came in by are
    const middle = this.w ? (this.view + this.vw / 2) / this.w : 0;
    this.vw = window.innerWidth;
    this.h = window.innerHeight;
    this.w = Math.max(this.vw, Math.round(this.h * WORLD_ASPECT));
    this.canvas.width = Math.round(this.vw * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    // every flower is drawn at the same size, which follows the garden's size
    // (not the screen's), so a phone shows the same garden as a desktop
    this.scale = artScale(this.w, this.h); // per BASE px, for the places
    this.flowerScale = this.scale / DETAIL; // per art px of a drawing
    for (const p of this.places) p.layout(this.w, this.h, this.scale);
    this.scrollTo(middle * this.w - this.vw / 2);
  }

  // ---------- scrolling ----------

  scrollTo(x) {
    const kept = Math.min(this.w - this.vw, Math.max(0, x));
    if (kept !== x) this.fling = 0; // ran into the end
    // by whole screen px, so the grain stays crisp
    const view = Math.round(kept);
    const by = view - this.view; // > 0: on to the right
    this.view = view;
    for (const p of this.places) p.placeButton(view);
    if (by) this.onScroll?.(by);
  }

  // Scroll just far enough that this stretch of the garden is on screen.
  reveal(x0, x1, margin = 24) {
    if (x0 - margin < this.view) this.scrollTo(x0 - margin);
    else if (x1 + margin > this.view + this.vw) this.scrollTo(x1 + margin - this.vw);
  }

  // ny 0..1 spans the strip of ground new flowers are planted in; people can
  // drag them anywhere, up into the sky too. Lower flowers are drawn in front.
  groundY(ny) {
    return this.h * (0.6 + 0.36 * ny);
  }

  nyFor(y) {
    return (y / this.h - 0.6) / 0.36;
  }

  // ---------- places ----------

  addPlace(place) {
    this.places.push(place);
    place.layout(this.w, this.h, this.scale);
    place.placeButton(this.view);
    // reached by keyboard: bring it on screen
    place.onFocus = (p) => p.rect && this.reveal(p.rect.x, p.rect.x + p.rect.w);
  }

  placeAt(px, py) {
    return this.places.find((p) => p.hit(px, py)) || null;
  }

  // ---------- flowers ----------

  setFlowers(list) {
    this.flowers = list;
    if (!list.includes(this.hovered)) this.hovered = null;
    this.#sort();
  }

  #sort() {
    this.flowers.sort((a, b) => a.ny - b.ny);
  }

  // Would a flower standing here hide one of the places at the back?
  #inTheWay(nx, ny) {
    const s = this.scale;
    const x = nx * this.w;
    const y = this.groundY(ny);
    const box = { x: x - 50 * s, y: y - 120 * s, w: 100 * s, h: 120 * s };
    return this.places.some(({ rect: r }) => r && box.x < r.x + r.w && box.x + box.w > r.x && box.y < r.y + r.h && box.y + box.h > r.y);
  }

  // Find the most open patch of ground on screen (the part of the garden
  // that's showing), out of the way of the places.
  findSpot() {
    const groundH = this.h * 0.36;
    const from = (this.view + 0.06 * this.vw) / this.w;
    const span = (0.88 * this.vw) / this.w;
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < 64; i++) {
      const nx = from + Math.random() * span;
      const ny = 0.1 + Math.random() * 0.85;
      if (i < 48 && this.#inTheWay(nx, ny)) continue; // if nowhere's free, anywhere will do
      let nearest = Infinity;
      for (const f of this.flowers) {
        const dx = (f.nx - nx) * this.w;
        const dy = (f.ny - ny) * groundH * 2.2;
        nearest = Math.min(nearest, Math.hypot(dx, dy));
      }
      if (nearest > bestScore) {
        bestScore = nearest;
        best = { nx, ny };
      }
    }
    return best;
  }

  plant(pixels, colors) {
    const f = new Flower({ ...this.findSpot(), pixels, colors, tendedAt: Date.now() });
    this.flowers.push(f);
    this.#sort();
    this.onChange('plant', [f]);
    return f;
  }

  remove(flower) {
    this.flowers = this.flowers.filter((f) => f !== flower);
    if (this.hovered === flower) this.hovered = null;
    this.onChange('remove', [flower]);
  }

  #placement(f) {
    const at = f.carry?.at;
    if (at) return { x: at.x, y: at.y, s: this.flowerScale };
    return { x: f.nx * this.w, y: this.groundY(f.ny), s: this.flowerScale };
  }

  // ---------- carried by someone else ----------

  // Someone in another garden is carrying this flower: show it in their hand.
  carry(f, nx, ny) {
    if (f === this.dragging) return; // ours to carry here
    f.carry ??= { at: null, vel: { x: 0, y: 0 } };
    f.carry.to = { nx, ny };
    f.carry.letGo = null;
  }

  // They let go (or left). It stays where they had it until the room says
  // where it was put down, then settles there.
  letGo(f) {
    const c = f.carry;
    if (!c || c.letGo) return;
    c.letGo = { at: performance.now(), nx: f.nx, ny: f.ny };
  }

  #glide(f, dt, now) {
    const c = f.carry;
    let to = c.to;
    let home = false;
    if (c.letGo) {
      const putDown = f.nx !== c.letGo.nx || f.ny !== c.letGo.ny;
      if (putDown || now - c.letGo.at > DROP_WAIT_MS) {
        to = { nx: f.nx, ny: f.ny };
        home = true;
      }
    }
    const tx = to.nx * this.w;
    const ty = this.groundY(to.ny);
    if (!c.at) c.at = { x: f.nx * this.w, y: this.groundY(f.ny) }; // it's lifted from where it stood
    const [x, vx] = smoothDamp(c.at.x, tx, c.vel.x, CARRY_GLIDE_S, dt);
    const [y, vy] = smoothDamp(c.at.y, ty, c.vel.y, CARRY_GLIDE_S, dt);
    c.at = { x, y };
    c.vel = { x: vx, y: vy };
    if (home && Math.hypot(tx - x, ty - y) < 0.5 && Math.hypot(vx, vy) < 5) delete f.carry;
  }

  // Put the flower so that its grabbed point (gx, gy, in art px from its base)
  // sits under the pointer.
  #moveTo(f, px, py, gx, gy) {
    const s = this.flowerScale;
    const y = Math.min(this.h, Math.max(this.h * 0.06, py - gy * s));
    f.ny = this.nyFor(y);
    f.nx = Math.min(1, Math.max(0, (px - gx * s) / this.w));
  }

  flowerAt(px, py) {
    for (let i = this.flowers.length - 1; i >= 0; i--) {
      const f = this.flowers[i];
      const { x, y, s } = this.#placement(f);
      const lx = (px - x) / s + f.box.cx;
      const ly = (py - y) / s + f.box.bottom + f.lift;
      const m = 4 * DETAIL;
      if (lx < -m || ly < -m || lx > ART + m || ly > f.box.bottom + f.lift + m) continue;
      if (f.hitTest(lx, ly)) return f;
    }
    return null;
  }

  // ---------- input ----------

  // Press a flower and release in place → tend it. Press and drag → move it.
  // Press a place and release in place → go there. Press anywhere else (or a
  // place) and drag → scroll the garden sideways. Flowers are in front.
  // Pointers come in screen px; flowers and places are in the garden's px.
  #bindInput() {
    const c = this.canvas;
    const wx = (e) => e.clientX + this.view;

    c.addEventListener('pointerdown', (e) => {
      if (!this.active || this.press) return;
      this.fling = 0;
      const base = { id: e.pointerId, moved: false, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY };
      try { c.setPointerCapture(e.pointerId); } catch {}
      const f = this.flowerAt(wx(e), e.clientY);
      if (!f) {
        // a place, or the bare ground: either way, dragging scrolls
        const place = this.placeAt(wx(e), e.clientY);
        this.press = { ...base, place, swipe: { from: this.view, x: e.clientX, t: e.timeStamp, v: 0 } };
        return;
      }
      const p = this.#placement(f);
      this.press = {
        ...base,
        f,
        // where on the flower it was grabbed, in its own pixels
        gx: (wx(e) - p.x) / p.s,
        gy: (e.clientY - p.y) / p.s,
      };
    });

    c.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      const g = this.press;
      if (!g) {
        if (e.pointerType === 'mouse') {
          this.hovered = this.flowerAt(wx(e), e.clientY);
          this.hotPlace = this.hovered ? null : this.placeAt(wx(e), e.clientY);
          c.classList.toggle('over-flower', !!(this.hovered || this.hotPlace));
        }
        return;
      }
      if (e.pointerId !== g.id) return;
      g.cx = e.clientX;
      g.cy = e.clientY;
      const far = Math.hypot(e.clientX - g.sx, e.clientY - g.sy);
      if (g.swipe) {
        // places stay put: wandering off the press calls it off
        if (!g.moved && far > (g.place ? 12 : 6)) g.moved = true;
        if (!g.moved) return;
        const s = g.swipe;
        this.scrollTo(s.from - (e.clientX - g.sx));
        const dt = (e.timeStamp - s.t) / 1000;
        if (dt > 0) s.v = 0.7 * ((e.clientX - s.x) / dt) + 0.3 * s.v;
        s.x = e.clientX;
        s.t = e.timeStamp;
        return;
      }
      if (!g.moved && far > 6) {
        g.moved = true;
        this.dragging = g.f;
        c.classList.add('dragging');
      }
      if (g.moved) this.#moveTo(g.f, wx(e), e.clientY, g.gx, g.gy);
    });

    const end = (e) => {
      const g = this.press;
      if (!g || e.pointerId !== g.id) return;
      this.press = null;
      const { f, place, moved, swipe } = g;
      if (swipe) {
        if (moved) {
          // let go mid-swipe: it slides on a little (unless the finger had stopped)
          if (e.type === 'pointerup' && e.timeStamp - swipe.t < 80) this.fling = -swipe.v;
          return;
        }
        if (!place || e.type !== 'pointerup') return;
        this.hotPlace = null;
        c.classList.remove('over-flower');
        place.go();
        return;
      }
      if (!moved) {
        // a flower whose stem has begun to go is past saving
        if (e.type === 'pointerup' && f.canTend(Date.now())) this.onTend(f);
        return;
      }
      this.dragging = null;
      c.classList.remove('dragging');
      this.#sort();
      this.onChange('move', [f]);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);

    c.addEventListener('pointerleave', () => {
      if (this.press) return;
      this.hovered = null;
      this.hotPlace = null;
      c.classList.remove('over-flower');
    });

    // the wheel (or a trackpad) scrolls it sideways, whichever way it's turned
    c.addEventListener('wheel', (e) => {
      if (!this.active || this.w <= this.vw) return;
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.vw : 1;
      this.fling = 0;
      this.scrollTo(this.view + d * unit);
      this.#followHand();
    }, { passive: false });
  }

  // The garden scrolled under a flower someone's carrying: it stays in their hand.
  #followHand() {
    const g = this.press;
    if (g?.f && g.moved) this.#moveTo(g.f, g.cx + this.view, g.cy, g.gx, g.gy);
  }

  // Sliding on after a swipe, or carrying a flower up to the screen's edge.
  #scroll(dt) {
    if (this.w <= this.vw) return;
    const g = this.press;
    if (g?.f && g.moved) {
      const into = g.cx < EDGE ? g.cx - EDGE : g.cx > this.vw - EDGE ? g.cx - (this.vw - EDGE) : 0;
      if (into) {
        this.scrollTo(this.view + (into / EDGE) * EDGE_SPEED * dt);
        this.#followHand();
      }
      return;
    }
    if (!this.fling || g) return;
    this.scrollTo(this.view + this.fling * dt);
    this.fling *= Math.exp(-FLING_DECAY * dt);
    if (Math.abs(this.fling) < 8) this.fling = 0;
  }

  // ---------- render ----------

  #frame(ms) {
    const t = ms / 1000;
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.001, (ms - (this.lastMs ?? ms)) / 1000 || 1 / 60));
    this.lastMs = ms;
    for (const f of this.flowers) if (f.carry) this.#glide(f, dt, ms);
    this.#scroll(dt);
    const ctx = this.ctx;
    const { h, dpr, view, vw } = this;

    // let the dead go
    const dead = this.flowers.filter((f) => f.isGone(now));
    if (dead.length) {
      this.flowers = this.flowers.filter((f) => !dead.includes(f));
      if (dead.includes(this.hovered)) this.hovered = null;
      this.onChange('gone', dead);
    }

    // drawn in the garden's px, shifted by how far it's scrolled
    ctx.setTransform(dpr, 0, 0, dpr, -view * dpr, 0);
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = settings.background;
    ctx.fillRect(view, 0, vw, h);

    // the places at the back, far off behind the flowers
    for (const p of this.places) p.draw(ctx, t, this.active && (p === this.hotPlace || p.focused), this.still);

    // flowers in someone's hand, ours or another's, are drawn on top until set down
    const held = (f) => f === this.dragging || !!f.carry;
    const order = [...this.flowers.filter((f) => !held(f)), ...this.flowers.filter(held)];
    if (this.dragging && !this.flowers.includes(this.dragging)) order.push(this.dragging);
    for (const f of order) {
      const { x, y, s } = this.#placement(f);
      const half = ART * s;
      if (x + half < view || x - half > view + vw) continue;
      f.update(now);

      const amp = (f === this.hovered || f === this.dragging || (f.carry && !f.carry.letGo) ? 0.07 : 0.022);
      const shear =
        Math.sin(t * 0.85 + f.phase) * amp + Math.sin(t * 1.9 + f.phase * 2) * amp * 0.25;

      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.transform(1, 0, shear, 1, 0, 0);
      // the grown stem first, so it shows through the grain at the paper's edge
      if (f.stem) ctx.drawImage(f.stem.canvas, -f.box.cx * s, -f.stem.h * s, ART * s, f.stem.h * s);
      ctx.drawImage(f.canvas, -f.box.cx * s, -(f.box.bottom + f.lift) * s, ART * s, ART * s);
      ctx.restore();
    }

    requestAnimationFrame((tt) => this.#frame(tt));
  }
}
