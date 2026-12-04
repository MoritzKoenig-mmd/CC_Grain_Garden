// WHAT THIS FILE IS: garden.js runs the garden itself, the big canvas that fills the screen. It
// does three things:
// 1. LAYOUT: works out how big the garden is (as tall as the screen, about 1.39 times as wide)
//    and where each flower stands.
// 2. INPUT: listens to the mouse, finger or pen. Press and release on a flower: tend it. Press
//    and drag a flower: move it. Drag the ground: scroll sideways. Press the gate or the tree at
//    the back: go there.
// 3. DRAWING: about 60 times a second (each time is a "frame", as in a film) it repaints
//    everything: the background, the places at the back, then every flower from back to front,
//    each swaying slightly.
// It also shows flowers that other visitors are carrying around, gliding smoothly toward where
// their hands are.
import { ART, DETAIL, artScale, WORLD_ASPECT } from './config.js';
import { Flower } from './flower.js';
import { settings } from "./settings.js";
import { smoothDamp } from './bee.js';

// Tuning numbers. Names ending in _S are seconds, _MS milliseconds; px/s means pixels per second.
const CARRY_GLIDE_S = 0.12; // how long a flower someone else carries takes to catch up with their hand
const DROP_WAIT_MS = 2000; // after they let go, how long it waits for where they put it down
const FLING_DECAY = 4; // how quickly a flung garden slows down (1/s)
const EDGE = 56; // carrying a flower this close to the screen's edge scrolls the garden that way
const EDGE_SPEED = 700; // at most this fast (px/s), right at the edge

// COORDINATES: positions in the garden are measured in "garden pixels" from its left edge. The
// screen is a window onto part of it, and "view" is how far that window has been slid to the
// right, so a point at x on screen is at x + view in the garden. Flowers store their position as
// fractions (nx 0.5 is halfway across), so they keep their spot when the window changes size.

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
  // The constructor sets everything up: the canvas and its "context" (ctx, the paintbrush object
  // the browser provides for drawing on a canvas), the callbacks from main.js, an empty list of
  // flowers, and the starting state. "still" is true if the visitor has asked their device for
  // reduced motion (an accessibility setting); the places then don't sway. Then it starts
  // listening for input, sizes itself to the window (and again whenever the window changes), and
  // starts the frame loop.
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
    // requestAnimationFrame(fn) asks the browser "call fn just before you next refresh the
    // screen" (usually 60 times a second). #frame asks again at its end, so this carries on
    // forever: that's the animation loop.
    requestAnimationFrame((t) => this.#frame(t));
  }

  // ---------- layout ----------

  // resize(): runs whenever the window changes size. dpr (the "device pixel ratio") is how many
  // real screen dots make one CSS pixel: on sharp "retina" screens it's 2, so the canvas gets
  // twice as many pixels to stay crisp (capped at 2 to stay fast). The garden's height is the
  // window's; its width is the height times WORLD_ASPECT, but never narrower than the window.
  // Then the flower size is worked out (artScale in config.js), the places at the back are laid
  // out, and the view stays centred on the same part of the garden as before.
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

  // scrollTo(x): slide the window so its left edge is at garden position x, kept between 0 and
  // the far end. Hitting an end stops any sliding (fling). Rounded to whole pixels so the grain
  // stays crisp. The invisible place buttons move along, and onScroll (set in main.js) is told
  // how far it moved.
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

  // reveal(x0, x1): scroll just enough to bring that stretch on screen (used when the keyboard
  // moves to a place that's off screen).

  // Scroll just far enough that this stretch of the garden is on screen.
  reveal(x0, x1, margin = 24) {
    if (x0 - margin < this.view) this.scrollTo(x0 - margin);
    else if (x1 + margin > this.view + this.vw) this.scrollTo(x1 + margin - this.vw);
  }

  // groundY(ny) turns a flower's ny (0 to 1) into a height on screen: new flowers are planted in
  // the strip from 60% to 96% of the way down. nyFor(y) does the reverse. Flowers can be dragged
  // outside that strip (an ny below 0 is above it, in the sky).

  // ny 0..1 spans the strip of ground new flowers are planted in; people can
  // drag them anywhere, up into the sky too. Lower flowers are drawn in front.
  groundY(ny) {
    return this.h * (0.6 + 0.36 * ny);
  }

  nyFor(y) {
    return (y / this.h - 0.6) / 0.36;
  }

  // ---------- places ----------

  // addPlace(place): add one of the places (gate or tree, from places.js) to draw at the back.
  // placeAt(px, py): which place, if any, is at that garden position.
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

  // setFlowers(list): replace all the flowers (used when the shared room changes). #sort(): order
  // the flowers by ny, from the back (higher up) to the front (lower down). They're painted in
  // list order, later ones covering earlier ones, so lower flowers appear in front, like
  // perspective.
  setFlowers(list) {
    this.flowers = list;
    if (!list.includes(this.hovered)) this.hovered = null;
    this.#sort();
  }

  #sort() {
    this.flowers.sort((a, b) => a.ny - b.ny);
  }

  // #inTheWay(nx, ny): would a flower standing there cover the gate or the tree? It takes a rough
  // rectangle where the flower would be and checks whether it overlaps a place's rectangle (two
  // rectangles overlap when each starts before the other ends, both across and down).

  // Would a flower standing here hide one of the places at the back?
  #inTheWay(nx, ny) {
    const s = this.scale;
    const x = nx * this.w;
    const y = this.groundY(ny);
    const box = { x: x - 50 * s, y: y - 120 * s, w: 100 * s, h: 120 * s };
    return this.places.some(({ rect: r }) => r && box.x < r.x + r.w && box.x + box.w > r.x && box.y < r.y + r.h && box.y + box.h > r.y);
  }

  // findSpot(): where to plant a new flower. It tries 64 random spots on the visible part of the
  // ground and keeps the one furthest from any existing flower, so the garden fills in evenly.
  // The first 48 tries skip spots that would cover a place; if none works, the last 16 take any
  // spot. Up and down distances count 2.2 times more, because the planting strip is short.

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

  // plant(pixels, colors): make a new Flower from the drawing at the best free spot, add it,
  // re-sort, and report "plant" to main.js (which tells the room). remove(flower): take one out
  // and report "remove".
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

  // #placement(f): where to draw a flower: its spot in the garden or, while someone else carries
  // it, wherever it is in their hand right now. s is its scale (screen pixels per drawing pixel).
  #placement(f) {
    const at = f.carry?.at;
    if (at) return { x: at.x, y: at.y, s: this.flowerScale };
    return { x: f.nx * this.w, y: this.groundY(f.ny), s: this.flowerScale };
  }

  // CARRIED BY SOMEONE ELSE: while another visitor drags a flower, their position arrives about
  // 12 times a second (bees.js). Jumping 12 times a second would look jerky, so the flower glides
  // smoothly toward each new position instead.

  // ---------- carried by someone else ----------

  // carry(f, nx, ny): mark the flower as carried and set where it should glide to. "??=" means
  // "set this only if it isn't set yet".

  // Someone in another garden is carrying this flower: show it in their hand.
  carry(f, nx, ny) {
    if (f === this.dragging) return; // ours to carry here
    f.carry ??= { at: null, vel: { x: 0, y: 0 } };
    f.carry.to = { nx, ny };
    f.carry.letGo = null;
  }

  // letGo(f): note when they let go. The flower then waits (up to 2 seconds) for the room to say
  // where it was finally put down, and glides there.

  // They let go (or left). It stays where they had it until the room says
  // where it was put down, then settles there.
  letGo(f) {
    const c = f.carry;
    if (!c || c.letGo) return;
    c.letGo = { at: performance.now(), nx: f.nx, ny: f.ny };
  }

  // #glide(...): one step of the glide. Once the flower has been let go and either the room has
  // reported its new spot or 2 seconds have passed, it heads "home" to its stored spot.
  // smoothDamp (bee.js) moves it a step closer, like a spring with a damper that never
  // overshoots. Once it's home and nearly still, the "carried" mark is removed.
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

  // #moveTo(...): while dragging, place the flower so that the exact point you grabbed stays
  // under your finger (rather than its base or middle), kept on screen up and down and inside the
  // garden sideways.

  // Put the flower so that its grabbed point (gx, gy, in art px from its base)
  // sits under the pointer.
  #moveTo(f, px, py, gx, gy) {
    const s = this.flowerScale;
    const y = Math.min(this.h, Math.max(this.h * 0.06, py - gy * s));
    f.ny = this.nyFor(y);
    f.nx = Math.min(1, Math.max(0, (px - gx * s) / this.w));
  }

  // flowerAt(px, py): which flower is at this garden position? It checks from the frontmost
  // flower backward (the end of the list is the front), turns the position into that flower's own
  // drawing pixels, skips the flower quickly if the point is outside its rectangle, and otherwise
  // asks hitTest (flower.js) whether a living pixel is there. The first hit wins.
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

  // INPUT. Browsers report "pointer events" for mouse, finger and pen alike: pointerdown
  // (pressed), pointermove (moved), pointerup (released) and pointercancel (interrupted, by the
  // system for example). Each event says where (clientX and clientY, on screen) and which pointer
  // (pointerId, so two fingers aren't confused). "press" remembers the current press until it
  // ends.

  // ---------- input ----------

  // Press a flower and release in place → tend it. Press and drag → move it.
  // Press a place and release in place → go there. Press anywhere else (or a
  // place) and drag → scroll the garden sideways. Flowers are in front.
  // Pointers come in screen px; flowers and places are in the garden's px.
  #bindInput() {
    const c = this.canvas;
    // wx(e): the event's screen position as a garden position (adds how far the garden is
    // scrolled).
    const wx = (e) => e.clientX + this.view;

    // PRESSED: ignored if the garden isn't active or another press is still going on.
    // setPointerCapture makes sure this pointer's events keep coming even if it wanders off the
    // canvas. If a flower is under the pointer, remember which, and exactly where on it it was
    // grabbed; otherwise remember the place (if any) and get ready to swipe.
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

    // MOVED: with nothing pressed, a mouse is only hovering, so remember which flower or place is
    // under it (it then sways more and the cursor becomes a hand). During a press: once the
    // pointer has travelled more than 6 pixels (12 if it started on a place), it counts as a drag
    // rather than a click. Dragging the ground scrolls the garden; dragging a flower moves it.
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
        // s.v tracks the swipe's speed in pixels per second, smoothed (70% new, 30% old) so one
        // last jittery movement doesn't dominate. It's used for the fling when the finger lets
        // go.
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

    // RELEASED (or cancelled): finish the press. A swipe that moved: if the finger was still
    // moving as it let go, the garden keeps sliding (the fling) and slows down. A press on a
    // place that didn't move: go there. A press on a flower that didn't move: tend it, unless
    // it's too far gone. A flower that was dragged: put it down, re-sort, and report "move".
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

    // The pointer left the canvas: nothing is hovered any more.
    c.addEventListener('pointerleave', () => {
      if (this.press) return;
      this.hovered = null;
      this.hotPlace = null;
      c.classList.remove('over-flower');
    });

    // The mouse wheel or trackpad scrolls sideways, whether turned up and down or swiped left and
    // right. deltaMode says whether the amount is in pixels, lines (about 16 pixels) or pages.
    // preventDefault stops the browser doing its own scrolling, and "passive: false" is what
    // allows that.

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

  // #followHand(): if the garden scrolls while you're dragging a flower, the flower stays under
  // your finger.

  // The garden scrolled under a flower someone's carrying: it stays in their hand.
  #followHand() {
    const g = this.press;
    if (g?.f && g.moved) this.#moveTo(g.f, g.cx + this.view, g.cy, g.gx, g.gy);
  }

  // #scroll(dt): called every frame. While a flower is dragged near the screen's left or right
  // edge (within 56 pixels), the garden scrolls that way, faster the closer it gets. Otherwise,
  // after a swipe, the garden slides on at its fling speed, which shrinks a little every frame
  // (like friction) until it stops.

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

  // #frame(ms): ONE FRAME of the animation, about 60 a second. ms is the time in milliseconds; dt
  // is the time since the last frame in seconds (kept between 0.001 and 0.1, so a tab that was
  // frozen doesn't make things jump). In order: move carried flowers and the scroll; remove
  // flowers that have withered away completely (and report "gone"); fill the visible part with
  // the background colour; draw the gate and the tree at the back; then draw every flower.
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

    // setTransform shifts all drawing left by "view", so the code can draw at garden positions
    // and the right part ends up on screen; it also scales by dpr for sharp screens.
    // imageSmoothingEnabled = false keeps enlarged pixels as hard squares instead of blurring
    // them, which is essential for the grainy look.

    // drawn in the garden's px, shifted by how far it's scrolled
    ctx.setTransform(dpr, 0, 0, dpr, -view * dpr, 0);
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = settings.background;
    ctx.fillRect(view, 0, vw, h);

    // the places at the back, far off behind the flowers
    for (const p of this.places) p.draw(ctx, t, this.active && (p === this.hotPlace || p.focused), this.still);

    // Flowers in someone's hand go to the end of the drawing order, so they're painted on top of
    // the rest.

    // flowers in someone's hand, ours or another's, are drawn on top until set down
    const held = (f) => f === this.dragging || !!f.carry;
    const order = [...this.flowers.filter((f) => !held(f)), ...this.flowers.filter(held)];
    if (this.dragging && !this.flowers.includes(this.dragging)) order.push(this.dragging);
    for (const f of order) {
      const { x, y, s } = this.#placement(f);
      const half = ART * s;
      // Flowers entirely outside the visible part are skipped (less work). f.update(now) repaints
      // the flower's withering if it has moved on.
      if (x + half < view || x - half > view + vw) continue;
      f.update(now);

      // THE SWAY: each flower leans gently to and fro, a "shear", like pushing the top of a deck
      // of cards sideways while the bottom stays put. Two sine waves of different speeds make it
      // irregular, and each flower's own phase keeps them out of step. A flower that's hovered or
      // held sways about three times as much, as if it noticed you.
      const amp = (f === this.hovered || f === this.dragging || (f.carry && !f.carry.letGo) ? 0.07 : 0.022);
      const shear =
        Math.sin(t * 0.85 + f.phase) * amp + Math.sin(t * 1.9 + f.phase * 2) * amp * 0.25;

      // ctx.save and ctx.restore: for a moment move the drawing origin to the flower's foot and
      // apply its sway, then put everything back. drawImage copies the flower's small canvas onto
      // the garden canvas, enlarged by s, with its base at the foot.
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.transform(1, 0, shear, 1, 0, 0);
      // the grown stem first, so it shows through the grain at the paper's edge
      if (f.stem) ctx.drawImage(f.stem.canvas, -f.box.cx * s, -f.stem.h * s, ART * s, f.stem.h * s);
      ctx.drawImage(f.canvas, -f.box.cx * s, -(f.box.bottom + f.lift) * s, ART * s, ART * s);
      ctx.restore();
    }

    // Book the next frame: the loop goes on.
    requestAnimationFrame((tt) => this.#frame(tt));
  }
}
