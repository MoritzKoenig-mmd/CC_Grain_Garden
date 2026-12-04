// WHAT THIS FILE IS: bees.js shows the bees of everyone else who is here right now, so you can
// see you're not alone. It works in two directions:
// - OUT: about 12 times a second this browser tells the room where its own bee is, which place
//   it's in, and which flower (if any) it's dragging.
// - IN: whenever someone else's message arrives, their bee is created, moved or removed here.
// It uses playhtml's "presence" feature: short lived information about who is here at the moment.
// Unlike the flowers, presence isn't stored: when someone closes their tab, their bee simply
// disappears.

// Everyone else's bees. Each garden tells the room where its own bee is (as a
// share of its screen, so it lands on the same spot of a garden of any size;
// in the garden, which scrolls, as a share of the whole garden)
// and which place it's in; the bees of people in the same place fly here too.
// Positions go through playhtml presence, which nobody stores and which goes
// when its owner does. It takes about 20 writes a second at most, so a bee is
// sent ~12 times a second and glides between those on the same spring the
// following bee uses.
//
// A flower being dragged rides along in the same message (one message, so the
// two together stay inside that budget): the others see it carried across
// their garden, and when it's let go it settles where the room says it was put.

import { settings, onSettings } from './settings.js';
import { smoothDamp } from './bee.js';

// SEND_MS: send our position at most every 80 milliseconds (about 12 times a second), because
// playhtml only accepts about 20 messages a second. GLIDE_S: how smoothly other bees move between
// the positions they send. KEY: the name our bee's information is filed under in our presence.
const SEND_MS = 80; // how often our bee's position goes out, at most
const GLIDE_S = 0.12; // how long another bee takes to catch up with where it was last seen
const KEY = 'bee';

// MEETING: bees only meet in these three places. The bee of someone who is drawing, or looking at
// the album, isn't shown anywhere.

// The places where bees meet. In the studio or the album nobody's in the
// garden, so their bee isn't either, and no other bees fly over the sheet.
const MEETING = new Set(['gate', 'garden', 'tree']);

export class OtherBees {
  // people: playhtml.people · bee: our own Bee · where(): the place we're in ·
  // garden: for the flower we're carrying and the ones others carry
  // The constructor listens for changes in everyone's presence (#heard), keeps the bees' size in
  // step with the settings, says goodbye when the tab closes, and starts a frame loop.
  constructor(people, bee, where, garden) {
    this.people = people;
    this.bee = bee;
    this.where = where;
    this.garden = garden;
    this.others = new Map(); // pid → { el, at, vel, target, facing }
    this.carried = new Map(); // pid → id of the flower they're carrying
    this.lastSent = 0;
    this.sent = 'null';
    this.last = 0;

    people.onChange([KEY], (everyone) => this.#heard(everyone));
    onSettings(() => {
      for (const o of this.others.values()) o.el.style.width = `${settings.beeSize}px`;
    });
    // say we've gone as the tab goes, rather than waiting to be timed out
    window.addEventListener('pagehide', () => this.#send(null, true));
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  // ---------- our bee, out ----------

  // #mine(): our bee's message: the place (p), our bee's position (x, y) as shares of the screen
  // or the garden, which way it faces (f), and the flower we're dragging (d: its id and
  // position). Numbers are rounded to 4 decimals to keep messages small. If there's nothing to
  // say: null.

  // { p: place, x, y, f: our bee, d: the flower we're carrying }, or null
  #mine() {
    const { bee } = this;
    const place = this.where();
    if (!MEETING.has(place)) return null;
    const r = (v) => Math.round(v * 10000) / 10000;
    const msg = { p: place };
    // (a finger has no bee, but can still carry a flower)
    if (bee.at && bee.el.classList.contains('shown')) {
      const { x, y } = this.#share(place, bee.at);
      Object.assign(msg, { x: r(x), y: r(y), f: bee.facing });
    }
    const d = this.garden.dragging;
    if (d && place === 'garden') msg.d = { id: d.id, nx: r(d.nx), ny: r(d.ny) };
    return 'x' in msg || msg.d ? msg : null;
  }

  // #share and #px convert between screen pixels and shares (0 to 1). Sending shares rather than
  // pixels means a bee lands on the same spot whether the garden is shown on a big monitor or a
  // small phone. In the garden, positions are shares of the whole (wider, scrollable) garden, so
  // the bee hovers over the same flower for everyone.

  // Screen px ↔ shares of the place: the gate and the tree are one screen,
  // the garden is wider than that and scrolled.
  #share(place, { x, y }) {
    const g = this.garden;
    if (place === 'garden') return { x: (x + g.view) / g.w, y: y / g.h };
    return { x: x / window.innerWidth, y: y / window.innerHeight };
  }

  // (in the garden's own px, so a bee doesn't lag behind as the garden scrolls)
  #px(place, { x, y }) {
    const g = this.garden;
    if (place === 'garden') return { x: x * g.w, y: y * g.h };
    return { x: x * window.innerWidth, y: y * window.innerHeight };
  }

  // #send(value, now): send our message, unless it's the same as the last one or less than 80
  // milliseconds have passed (now = true skips the wait; used when leaving). If it fails, it
  // simply tries again on a later frame.
  #send(value, now = false) {
    const t = performance.now();
    const text = JSON.stringify(value);
    if (text === this.sent || (!now && t - this.lastSent < SEND_MS)) return;
    this.sent = text;
    this.lastSent = t;
    try {
      this.people.setMyPresence(KEY, value);
    } catch {
      /* the room isn't there right now: try again next time */
    }
  }

  // ---------- theirs, in ----------

  // #heard(everyone): someone's presence changed. Go through everybody except ourselves: note the
  // flower they're dragging, if any; if they have a bee position, create their bee if it's new
  // ("hatch") and set where it should fly to. The bees of people who have gone are removed from
  // the page. Then update the carried flowers.
  #heard(everyone) {
    const seen = new Set();
    const carrying = new Map(); // pid → { id, nx, ny }
    for (const person of everyone) {
      if (person.isMe) continue;
      const b = person.presence?.[KEY];
      if (!b) continue;
      const d = b.d;
      if (b.p === 'garden' && d && typeof d.id === 'string' && Number.isFinite(d.nx) && Number.isFinite(d.ny)) {
        carrying.set(person.pid, d);
      }
      if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      seen.add(person.pid);
      let o = this.others.get(person.pid);
      if (!o) {
        o = this.#hatch();
        this.others.set(person.pid, o);
      }
      o.target = { x: b.x, y: b.y };
      o.place = b.p;
      o.facing = b.f === -1 ? -1 : 1;
    }
    for (const [pid, o] of this.others) {
      if (seen.has(pid)) continue;
      o.el.remove();
      this.others.delete(pid);
    }
    this.#carry(carrying);
  }

  // #carry(carrying): flowers now in someone's hand are shown gliding along with it
  // (garden.carry); flowers someone was carrying and isn't any more are let go (garden.letGo).

  // Flowers in other people's hands: carried along, and let go when they are.
  #carry(carrying) {
    const find = (id) => this.garden.flowers.find((f) => f.id === id);
    for (const d of carrying.values()) {
      const f = find(d.id);
      if (f) this.garden.carry(f, d.nx, d.ny);
    }
    for (const [pid, id] of this.carried) {
      if (carrying.get(pid)?.id === id) continue;
      const f = find(id);
      if (f) this.garden.letGo(f);
    }
    this.carried = new Map([...carrying].map(([pid, d]) => [pid, d.id]));
  }

  // #hatch(): create a new bee picture for another visitor ("other" puts it just below your own
  // bee).
  #hatch() {
    const el = document.createElement('img');
    el.src = 'img/bee.png';
    el.alt = '';
    el.className = 'bee other';
    el.setAttribute('aria-hidden', 'true');
    el.draggable = false;
    el.style.width = `${settings.beeSize}px`;
    document.body.append(el);
    return { el, at: null, vel: { x: 0, y: 0 }, target: null, facing: 1, place: null };
  }

  // ---------- every frame ----------

  // frame(now): every frame, send our own message (if it's due), then move each of the other
  // bees. A bee is only shown if its owner is in the same place as us; it glides toward its last
  // reported position with smoothDamp; in the garden, how far we've scrolled is subtracted, so it
  // hovers over the right spot of the garden even when that's off our screen.
  frame(now) {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - (this.last || now)) / 1000 || 1 / 60));
    this.last = now;
    this.#send(this.#mine());

    const here = this.where();
    for (const o of this.others.values()) {
      const show = !!o.target && MEETING.has(here) && o.place === here;
      o.el.classList.toggle('shown', show);
      if (!show) {
        o.at = null; // when it's back, it appears where it is rather than flying in from afar
        continue;
      }
      const spot = this.#px(here, o.target);
      if (!o.at) {
        o.at = spot;
        o.vel = { x: 0, y: 0 };
      } else {
        const [x, vx] = smoothDamp(o.at.x, spot.x, o.vel.x, GLIDE_S, dt);
        const [y, vy] = smoothDamp(o.at.y, spot.y, o.vel.y, GLIDE_S, dt);
        o.at = { x, y };
        o.vel = { x: vx, y: vy };
      }
      // where it is in the garden: over a part that's scrolled out of sight
      // (on a phone), it's off screen
      const sx = o.at.x - (here === 'garden' ? this.garden.view : 0);
      o.el.style.transform = `translate(${sx}px, ${o.at.y}px) translate(-50%, -50%) scale(${o.facing}, 1)`;
    }
  }
}
