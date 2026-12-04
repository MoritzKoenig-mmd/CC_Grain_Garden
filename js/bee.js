// WHAT THIS FILE IS: bee.js makes the little bee that flies about with your mouse. It's a small
// picture (img/bee.png) laid over the page and moved about 60 times a second. It has three ways
// of behaving:
// - following (the default): the bee flies along the path your mouse just took, a little behind
//   it, gliding smoothly. Your normal sprayed arrow cursor stays visible.
// - being the cursor (beeFollow switched off in dev mode): the bee sits exactly where the mouse
//   is and the normal cursor is hidden.
// - on touch screens, with no mouse: the bee flies loops round the middle of the screen on its
//   own.
// It also hides over the drawing sheet, waits at the edge when the mouse leaves the window, faces
// the way it flies, and grows a little over things you can press.

// The bee: the garden's cursor. Either it *is* the cursor (it sits on the
// pointer and the browser's own cursor is hidden), or, with beeFollow on, it
// flies along the trail the pointer leaves, beeOffset px of that trail behind
// it, while the sprayed arrow and hand point the way. Its width is beeSize.
// While following, it glides after its spot on the trail on a damped spring;
// beeSmooth is how long it takes to catch up (seconds), 0 is no smoothing.
// On the drawing sheet it keeps out of the way: the crosshair shows where paint lands.
// When the mouse leaves the window, the bee waits on the edge where it went out.
// A finger has no cursor to replace, so on a touch screen the bee is on its
// own: it wanders about the middle of the screen, never off it.

import { settings, onSettings } from './settings.js';

// things you can press or pick up (the same list the hand cursor uses in style.css)
// PRESSABLE is a "CSS selector", a description of page elements in the stylesheet's language;
// here it lists everything you can press. AWAY: where the bee hides (the drawing paper).
const PRESSABLE = '.word:not(:disabled), #garden.over-flower, #garden.dragging, #intro .door, #tree .note-btn, #tree .way';
const AWAY = '#paper';
const TURN_SPEED = 90; // px/s sideways before it turns to face the way it's going
const PERK_S = 0.08; // how quickly it grows over something pressable (s)
const WANDER_S = 0.45; // touch: how softly it follows its wandering path (s)
const WANDER_SPEED = 1; // touch: how quickly it goes round that path (1: a loop takes ~20 s)
const BOB = 5; // touch: how far it bobs up and down as it flies (px)
const FACE_SCROLL_MS = 700; // touch: after a scroll, it keeps facing that way this long
const TILT = 0.0006; // touch: how much it leans into climbs and dips (rad per px/s)

// smoothDamp(from, to, vel, time, dt): THE SMOOTH GLIDE used wherever something follows a moving
// target (the bee, other people's bees, carried flowers). Picture the object tied to its target
// by a spring, with a damper (like a door closer) so it never wobbles past. Each frame it takes
// the current position and speed and returns the new position and speed, one step closer. "time"
// is roughly how long it takes to catch up. The formula is a well known approximation from game
// engines; dt (the time since the last frame) makes it behave the same on a slow computer and a
// fast one.

// A critically damped spring (the usual "smooth damp"): eases in and out with
// no overshoot, at any frame rate. Returns [position, velocity].
export function smoothDamp(from, to, vel, time, dt) {
  const omega = 2 / time;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = from - to;
  const temp = (vel + omega * change) * dt;
  return [to + (change + temp) * decay, (vel - omega * temp) * decay];
}

// ease(...): a simpler smoothing that closes a fixed share of the remaining gap each moment. Used
// for the bee growing over pressable things.

// ease `from` towards `to`, closing most of the gap in `time` seconds
const ease = (from, to, time, dt) => to + (from - to) * Math.exp(-dt / time);

export class Bee {
  // The constructor creates the bee picture and adds it to the page, sets its starting state (the
  // note after each line says what it remembers), detects a touch screen ("hover: none" means the
  // device can't hover, so it's a finger), listens to the pointer, and starts its own frame loop.
  constructor() {
    this.el = document.createElement('img');
    this.el.src = 'img/bee.png';
    this.el.alt = '';
    this.el.className = 'bee';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.draggable = false;
    document.body.append(this.el);

    this.pointer = null; // where the pointer is, {x, y}
    this.trail = []; // where it has been, newest last
    this.at = null; // where the bee is drawn
    this.vel = { x: 0, y: 0 }; // and how fast it's going there (px/s)
    this.target = null; // what's under the pointer
    this.facing = 1; // 1: looking right (as drawn), -1: left
    this.perk = 1; // its size over something pressable
    this.exit = null; // where the mouse left the window, while it's gone
    this.last = 0; // time of the last frame
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // touch: the bee's on its own (see the top)
    this.touch = matchMedia('(hover: none)').matches;
    // touch: where on its wandering path it starts, so no two bees fly in step
    this.seed = Array.from({ length: 4 }, () => Math.random() * Math.PI * 2);
    this.scrollFacing = 0; // touch: the way the garden's being scrolled, lately
    this.scrollUntil = 0;

    window.addEventListener('pointermove', (e) => this.move(e), { passive: true });
    window.addEventListener('pointerdown', (e) => this.move(e), { passive: true });
    // out of the window: the bee stays behind on the edge
    document.addEventListener('pointerout', (e) => { if (!e.relatedTarget) this.leave(e); });

    onSettings(() => this.apply());
    this.apply();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  // apply(): set the bee's size from the settings, and hide the normal cursor (the "bee-cursor"
  // class, see style.css) when the bee is the cursor.
  apply() {
    this.el.style.width = `${settings.beeSize}px`;
    document.documentElement.classList.toggle('bee-cursor', !settings.beeFollow);
  }

  // move(e): the mouse moved. Touch is ignored (a finger doesn't steer the bee). Every position
  // the mouse passed through gets added to the trail.
  move(e) {
    if (e.pointerType === 'touch') return void (this.touch = true); // it carries on wandering
    this.touch = false; // a mouse after all
    this.target = e.target;
    this.exit = null;
    // every position the mouse reported since the last event, for a finer trail
    const points = e.getCoalescedEvents?.() ?? [];
    for (const c of points.length ? points : [e]) this.add({ x: c.clientX, y: c.clientY });
    this.trimTrail();
  }

  // add(p): add a point to the trail (skipping points less than half a pixel from the last, which
  // add nothing). The very first point also puts the bee there.
  add(p) {
    if (!this.pointer) {
      this.at = { ...p };
      this.vel = { x: 0, y: 0 };
    }
    this.pointer = p;
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 0.5) this.trail.push(p);
  }

  // wanderSpot(now): on touch screens, where the bee should be at this moment. Two slow sine
  // waves for each direction, at speeds that never line up, trace a path that loops and swoops
  // round the middle of the screen (a quarter of the width either side, 17.5% of the height)
  // without ever quite repeating.

  // touch: a smooth path round the middle of the screen. Two slow waves on
  // each axis, at speeds that never line up, so it loops and swoops and never
  // quite repeats, with no sudden turns.
  wanderSpot(now) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const t = (now / 1000) * WANDER_SPEED;
    const [a, b, c, d] = this.seed;
    const u = 0.62 * Math.sin(t * 0.29 + a) + 0.38 * Math.sin(t * 0.67 + b);
    const v = 0.6 * Math.sin(t * 0.41 + c) + 0.4 * Math.sin(t * 0.83 + d);
    return { x: w * (0.5 + 0.25 * u), y: h * (0.475 + 0.175 * v) };
  }

  // The garden scrolled (by > 0: on to the right). On a touch screen the bee
  // turns to face the way you're going, for as long as you keep going.
  scrolled(by) {
    if (!this.touch || !by) return;
    this.scrollFacing = Math.sign(by);
    this.scrollUntil = performance.now() + FACE_SCROLL_MS;
  }

  // hide(): forget everything and hide the bee.
  hide() {
    this.pointer = this.at = this.exit = null;
    this.trail = [];
    this.el.classList.remove('shown');
  }

  // leave(e): the mouse left the window. Find which of the four window edges is closest to the
  // last mouse position, and make that point on the edge the bee's destination, where it waits.

  // the mouse went out of the window: the bee flies to the edge it crossed
  leave(e) {
    if (e.pointerType === 'touch' || !this.pointer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const { x, y } = this.pointer;
    const edges = [
      [x, { x: 0, y }],
      [w - x, { x: w, y }],
      [y, { x, y: 0 }],
      [h - y, { x, y: h }],
    ];
    edges.sort((a, b) => a[0] - b[0]);
    this.exit = edges[0][1];
    this.target = null;
    this.add(this.exit);
    this.trimTrail();
  }

  // onScreen(p): move a point inward just enough for the whole bee picture to fit on the screen.

  // the exit point, moved in far enough that the whole bee is on screen
  onScreen(p) {
    const img = this.el;
    const ratio = img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.9;
    const hw = (settings.beeSize * this.perk) / 2;
    const hh = hw * ratio;
    const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
    return { x: clamp(p.x, hw, window.innerWidth - hw), y: clamp(p.y, hh, window.innerHeight - hh) };
  }

  // trimTrail(): the trail only needs to be as long as the distance the bee flies behind
  // (beeOffset), so older points are thrown away. It adds up the trail's lengths from the newest
  // point backward until the total is long enough.

  // keep only as much trail as the bee can be behind
  trimTrail() {
    const keep = settings.beeOffset + 4;
    let len = 0;
    for (let i = this.trail.length - 1; i > 0; i--) {
      len += Math.hypot(this.trail[i].x - this.trail[i - 1].x, this.trail[i].y - this.trail[i - 1].y);
      if (len > keep) {
        this.trail.splice(0, i - 1);
        return;
      }
    }
  }

  // behind(back): walk backward along the trail from the pointer, piece by piece, until "back"
  // pixels are covered, and return that exact point (part way along a piece if need be).

  // the point `back` px along the trail behind the pointer
  behind(back) {
    const t = this.trail;
    let left = back;
    for (let i = t.length - 1; i > 0; i--) {
      const a = t[i];
      const b = t[i - 1];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d >= left) {
        const k = left / d;
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      }
      left -= d;
    }
    return t[0] || this.pointer;
  }

  // frame(now): the bee's frame, about 60 times a second. On a touch screen it hands over to
  // touchFrame. Otherwise: hide over the drawing paper; then work out where the bee should be (a
  // point on the trail behind the pointer, or the window's edge if the mouse left) and glide
  // there with smoothDamp, or jump there if smoothing is off. As the cursor it sits exactly on
  // the pointer, so clicks land where the bee is.
  frame(now) {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - (this.last || now)) / 1000 || 1 / 60));
    this.last = now;
    if (this.touch) return this.touchFrame(now, dt);
    if (!this.pointer) return;

    const away = !!this.target?.closest?.(AWAY);
    this.el.classList.toggle('shown', !away);
    if (away) return;

    const prev = this.at;
    if (this.exit || settings.beeFollow) {
      // following, or settling on the edge after the mouse went out
      const spot = this.exit ? this.onScreen(this.exit) : this.behind(settings.beeOffset);
      if (settings.beeSmooth > 0) {
        const [x, vx] = smoothDamp(prev.x, spot.x, this.vel.x, settings.beeSmooth, dt);
        const [y, vy] = smoothDamp(prev.y, spot.y, this.vel.y, settings.beeSmooth, dt);
        this.at = { x, y };
        this.vel = { x: vx, y: vy };
      } else {
        this.at = { ...spot };
        this.vel = { x: (spot.x - prev.x) / dt, y: (spot.y - prev.y) / dt };
      }
    } else {
      // as the cursor it never lags: clicks land where the bee is
      this.at = { ...this.pointer };
      this.vel = { x: (this.at.x - prev.x) / dt, y: (this.at.y - prev.y) / dt };
    }

    // Turn to face the direction of flight, but only once it's moving sideways fast enough (90
    // pixels a second), so it doesn't flicker to and fro when nearly still.

    // face the way it's flying
    if (Math.abs(this.vel.x) > TURN_SPEED) this.facing = Math.sign(this.vel.x);

    const pressable = !settings.beeFollow && !!this.target?.closest?.(PRESSABLE);
    this.perk = ease(this.perk, pressable ? 1.15 : 1, PERK_S, dt);

    // Move the picture: translate(x, y) puts it at the spot, translate(-50%, -50%) centres it on
    // that spot, and scale(facing, ...) mirrors it to face left (a scale of -1 flips it) and
    // makes it a little bigger over pressable things.
    this.el.style.transform =
      `translate(${this.at.x}px, ${this.at.y}px) translate(-50%, -50%) scale(${this.facing * this.perk}, ${this.perk})`;
  }

  // touchFrame(now, dt): on touch screens. Hidden while the drawing sheet is open; otherwise it
  // glides toward its wandering spot. For a moment after you scroll the garden it faces the way
  // you scrolled; otherwise the way it's flying.

  // touch: wandering about the middle of the screen. It stays out of the way of the
  // drawing sheet (the crosshair shows where paint lands there).
  touchFrame(now, dt) {
    const away = document.getElementById('studio')?.hidden === false;
    this.el.classList.toggle('shown', !away);
    if (away) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!this.at) {
      this.at = { x: w / 2, y: h / 2 };
      this.vel = { x: 0, y: 0 };
    }
    // the screen may have turned or shrunk under it
    this.at = { x: Math.min(w, Math.max(0, this.at.x)), y: Math.min(h, Math.max(0, this.at.y)) };
    // pointer and trail stay empty, so a mouse arriving later starts fresh
    this.pointer = null;

    const spot = this.wanderSpot(now);
    const [x, vx] = smoothDamp(this.at.x, spot.x, this.vel.x, WANDER_S, dt);
    const [y, vy] = smoothDamp(this.at.y, spot.y, this.vel.y, WANDER_S, dt);
    this.at = { x, y };
    this.vel = { x: vx, y: vy };
    if (now < this.scrollUntil) this.facing = this.scrollFacing;
    else if (Math.abs(this.vel.x) > TURN_SPEED * 0.3) this.facing = Math.sign(this.vel.x);
    this.perk = 1;

    // A gentle bob up and down (two sine waves) and a tilt into climbs and dives that follows its
    // up and down speed, limited to 0.3 radians (about 17 degrees).

    // it bobs as it flies, and leans into its climbs and dips
    const bob = this.still ? 0 : Math.sin(now / 300) * BOB + Math.sin(now / 137) * BOB * 0.25;
    const tilt = Math.max(-0.3, Math.min(0.3, this.vel.y * TILT)) * this.facing;
    this.el.style.transform =
      `translate(${x}px, ${y + bob}px) translate(-50%, -50%) rotate(${tilt}rad) scale(${this.facing}, 1)`;
  }
}
