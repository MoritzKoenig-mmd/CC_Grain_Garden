// WHAT THIS FILE IS: main.js is the conductor. It's the first code file the page loads (see the
// last lines of index.html). Its job is to create every part of the piece (the garden, the
// drawing studio, the album, the bee, the gate, the tree, the dev panel) and wire them together,
// so that, for example, pressing "plant" in the studio puts a new flower in the garden and tells
// everyone else's garden about it. There is very little drawing in here; it's mostly about who
// talks to whom. Its sections, in order:
// - static film grain: makes the optional noise texture.
// - page level settings: background colour and text spray from dev mode.
// - one garden for everyone: keeping this browser's garden in step with the shared online "room".
// - wiring: building the garden, studio and album and connecting their buttons.
// - the world: moving between the three places (gate, garden, tree) and the web address.
//
// IMPORTS: each "import" line borrows pieces from another file in the js/ folder; the Garden, for
// example, comes from garden.js. Names starting with a capital letter (Flower, Garden, Studio...)
// are usually "classes": blueprints from which objects are built with the word "new". new
// Garden(...) builds the actual garden.
import { Flower } from './flower.js';
import { Garden } from './garden.js';
import { Studio } from './studio.js';
import { DevPanel } from './dev.js';
import { Bee } from './bee.js';
import { OtherBees } from './bees.js';
import { ScrollHint } from './hint.js';
import { Album } from './album.js';
import { Intro } from './intro.js';
import { TreeScene } from './tree.js';
import { TreePlace, GatePlace } from './places.js';
import { seedFlowers } from './seed.js';
import { settings, onSettings, lifespanMs, update, DEFAULTS } from './settings.js';
import * as store from './store.js';
import { connect } from './shared.js';

// grainTile(dark) makes a 256 by 256 square of random grey specks and returns it as a picture the
// stylesheet can repeat across the screen. It creates an invisible canvas, fills in its pixels
// one by one (every pixel is four numbers: red, green, blue and opacity), then turns the canvas
// into a picture address (toDataURL). Squaring the random number (r * r) makes most specks faint
// and only a few strong. Two versions are made: dark specks for light backgrounds, light specks
// for dark ones.

// ---------- static film grain ----------
// Two tiles: dark specks to multiply over light backgrounds, light specks to
// screen over dark ones. Generated once, never moves.
function grainTile(dark) {
  const n = 256;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(n, n);
  for (let j = 0; j < img.data.length; j += 4) {
    const r = Math.random();
    const k = r * r * 170; // mostly faint, a few strong specks
    const v = dark ? 255 - k : k;
    img.data[j] = img.data[j + 1] = img.data[j + 2] = v;
    img.data[j + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return `url(${c.toDataURL()})`;
}
const GRAIN = { light: grainTile(true), dark: grainTile(false) };

// applyLook() applies the look related dev settings to the page: the film grain's strength and
// the background colour. It also works out whether the background is dark by computing its
// brightness ("luminance": green counts most because our eyes are most sensitive to it, blue
// least). Below 110 out of 255 counts as dark, and the page then switches to light text and light
// grain (through the data-dark label, which style.css looks at).

// ---------- page-level settings ----------
function applyLook() {
  document.querySelector(".grain").style.opacity = String(settings.grain);
  const n = parseInt(settings.background.slice(1), 16);
  const lum = 0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255);
  document.documentElement.dataset.dark = String(lum < 110);
  const grain = document.querySelector(".grain");
  grain.style.backgroundImage = lum < 110 ? GRAIN.dark : GRAIN.light;
  grain.style.mixBlendMode = lum < 110 ? "screen" : "multiply";
  document.body.style.background = settings.background;
  applyTextSpray();
}

// applyTextSpray() copies the four text spray numbers from the settings into the #spray-fine
// filter in index.html, so moving a slider in dev mode changes the album's lettering immediately.

// The fine spray on the album's words, as set in dev mode.
function applyTextSpray() {
  const f = document.getElementById('spray-fine');
  if (!f) return;
  const { thick, soft, grain, ink } = settings.textSpray;
  f.querySelector('feMorphology').setAttribute('radius', String(thick));
  f.querySelector('feGaussianBlur').setAttribute('stdDeviation', String(soft));
  f.querySelector('feTurbulence').setAttribute('baseFrequency', String(grain));
  f.querySelector('feComposite[operator="arithmetic"]').setAttribute('k4', String(ink));
}

// THE SHARED GARDEN, IN PLAIN WORDS: everybody who opens the site sees the same garden. This
// works through playhtml, an online service that keeps a shared "room" of data and tells every
// connected browser the moment something in it changes (see js/shared.js). The rule is: the room
// is the truth. When you plant, move, tend or pick a flower, this code tells the room; when the
// room changes (because of you or anyone else), fromRoom() below makes your garden match it. If
// the room can't be reached (no internet, service down), the garden falls back to "alone" mode
// and keeps its flowers only in this browser.

// ---------- one garden for everyone ----------

// The garden lives in a shared room (js/shared.js) that everyone's garden
// follows. Until it answers, nothing is shown (the gate covers the garden on
// arrival anyway); if it can't be reached, this browser gardens alone, in its
// own localStorage, the way it used to.
// mode remembers which situation we're in: "connecting" at first, then "shared" or "alone".
// ("let", unlike "const", means the value may change later.)
let mode = 'connecting'; // → 'shared' | 'alone'
// room will hold the connection to the shared room once it exists (null means "nothing yet").
let room = null;
// early: if someone plants a flower in the few seconds before the room answers, it waits in this
// list and is handed over once we know where it belongs.
const early = []; // flowers planted before the room answered

// save(): writes the garden into this browser's storage, but only in "alone" mode. In shared mode
// the room keeps the flowers, and saving would overwrite this browser's private garden.

// localStorage keeps only the garden of someone gardening alone, so the shared
// garden never overwrites it
const save = () => {
  if (mode === 'alone') store.save(garden.flowers);
};

// changed(kind, flowers) is called by the garden whenever flowers are planted ("plant"), dragged
// ("move"), removed ("remove": picked into the album, or erased) or have withered away completely
// ("gone"). Depending on the mode it saves locally, parks the change in "early", or sends it to
// the room.

// Something happened to some flowers here: tell the room.
function changed(kind, flowers) {
  if (mode === 'alone') return save();
  if (mode === 'connecting') {
    for (const f of flowers) {
      const i = early.indexOf(f);
      if (kind === 'plant') early.push(f);
      else if (kind !== 'move' && i >= 0) early.splice(i, 1);
    }
    return;
  }
  // toRecord turns a Flower into a compact plain description that can travel over the internet
  // (see store.js). A move only sends the new position (nx, ny); anything else removes the flower
  // from the room.
  if (kind === 'plant') room.flowers.putMany(flowers.map(store.toRecord));
  else if (kind === 'move') room.flowers.patch(Object.fromEntries(flowers.map((f) => [f.id, { nx: f.nx, ny: f.ny }])));
  else for (const f of flowers) room.flowers.remove(f.id);
}

// redrawn(f): a flower was tended (redrawn) here, so send its new version to the room, or save
// locally.

// A flower was redrawn here.
function redrawn(f) {
  if (mode === 'shared') room.flowers.put(store.toRecord(f));
  else save();
}

// fromRoom(records) runs whenever the shared room changes. "records" holds every flower in the
// room as plain data. For each one it reuses the matching Flower already in our garden (found by
// its id, its unique name) or builds a new one. "rev" is a revision tag that changes every time a
// drawing changes: if ours is out of date, the new drawing replaces it. Flowers that are no
// longer in the room don't make it into the new list, so they vanish from our garden. Finally the
// garden receives the new list. "try / catch" skips any record that turns out to be unreadable
// instead of crashing.

// The room changed (anyone's doing, ours included): make the garden match it.
function fromRoom(records) {
  const here = new Map(garden.flowers.map((f) => [f.id, f]));
  const next = [];
  for (const r of Object.values(records)) {
    if (!store.isRecord(r)) continue;
    try {
      let f = here.get(r.id);
      if (!f) {
        f = new Flower({ ...r, pixels: store.decodeGrid(r.pixels, store.sizeOf(r)) });
      } else {
        if (f.rev !== r.rev) f.replace({ ...r, pixels: store.decodeGrid(r.pixels, store.sizeOf(r)) });
        // being tended here, its clock is held back until we let go of it
        else if (f.pausedAt == null) f.tendedAt = r.tendedAt;
        // the one we're carrying stays in our hand
        if (f !== garden.dragging) Object.assign(f, { nx: r.nx, ny: r.ny });
      }
      next.push(f);
    } catch {
      /* a record we can't read: leave it out */
    }
  }
  garden.setFlowers(next);
}

// THE WITHERING CLOCK IS SHARED: the four settings that decide how fast flowers wither (lifespan
// in minutes, when the fast phase starts, how long the last petals take, how long the stem takes)
// live in the room too, so everyone's flowers wither at the same pace. WITHERING lists their
// names; witheringOf(s) picks just those four out of the full settings.

// The withering settings are the room's, so a flower withers on the same
// clock for everyone.
const WITHERING = ['lifespanMin', 'fastAt', 'fastMs', 'stemMs'];
const witheringOf = (s) => Object.fromEntries(WITHERING.map((k) => [k, s[k]]));
// fromTheRoom is a little flag raised while a change from the room is being applied, so the code
// that reacts to settings changes (further down) knows not to send it straight back to the room,
// which would echo back and forth forever.
let fromTheRoom = false; // a settings change that came from the room, not from here

// witheringFromRoom(values) adopts whichever of the room's withering settings differ from ours.
// Number.isFinite checks that each is a real number, as protection against garbage data.
function witheringFromRoom(values) {
  const patch = {};
  for (const k of WITHERING) if (Number.isFinite(values[k]) && values[k] !== settings[k]) patch[k] = values[k];
  if (!Object.keys(patch).length) return;
  fromTheRoom = true;
  try {
    update(patch);
  } finally {
    fromTheRoom = false;
  }
}

// joinRoom() connects to the shared garden. "async" and "await" mean: this takes time (it goes
// over the internet), so wait for the answer without freezing the page. If connecting fails, we
// garden alone. If it works:
// 1. make sure the room has withering settings (a brand new room gets the defaults) and adopt
//    them;
// 2. switch to "shared" mode;
// 3. if the room has never been used, sow the six starter flowers from seed.js, so the first
//    visitor isn't alone;
// 4. hand over any flowers planted while we were connecting;
// 5. show the room's flowers, and from now on listen (onChange) for changes to the flowers and to
//    the withering settings;
// 6. connect the album to the shared album, and start showing other visitors' bees (OtherBees,
//    js/bees.js).
async function joinRoom() {
  try {
    room = await connect();
  } catch (err) {
    console.info('[garden] the shared garden is out of reach, gardening alone:', err?.message || err);
    gardenAlone();
    return;
  }
  // a new room starts with the default withering
  const w = room.withering.get();
  if (WITHERING.some((k) => !Number.isFinite(w[k]))) room.withering.set(witheringOf(DEFAULTS));
  witheringFromRoom(room.withering.get());

  mode = 'shared';
  // a brand-new room gets a few flowers, so the first visitor isn't alone
  if (!room.meta.get().seeded && !Object.keys(room.flowers.get()).length) {
    room.meta.set({ seeded: true });
    room.flowers.putMany(seedFlowers().map((r) => store.toRecord(new Flower(r))));
  }
  room.flowers.putMany(early.splice(0).map(store.toRecord));
  fromRoom(room.flowers.get());
  room.flowers.onChange(fromRoom);
  room.withering.onChange(witheringFromRoom);
  // the album is everyone's too
  album.useRoom(room.album);
  // and everyone else's bees, wherever we are both
  // The third thing handed to OtherBees is a tiny function that answers "where is this visitor
  // right now?": "studio" if the drawing sheet is open, "album" if the album is, otherwise the
  // current place (gate, garden or tree). "a ? b : c" is a compact way of writing "if a then b,
  // otherwise c".
  new OtherBees(room.people, bee, () => (studio.isOpen ? 'studio' : album.isOpen ? 'album' : here), garden);
  console.info('[garden] in the shared garden');
}

// clearGarden() belongs to the "clear garden" button in dev mode: it empties the shared room (so
// everyone's garden empties) or, when alone, just this browser's garden.

// Every flower out of the garden (from dev mode): out of everyone's, in the
// shared garden. It stays empty; it isn't sown again with the first flowers.
function clearGarden() {
  early.length = 0;
  if (mode === 'shared') room.flowers.clear();
  else {
    garden.setFlowers([]);
    save();
  }
}

// gardenAlone(): the fallback when the room can't be reached. Load the garden saved in this
// browser; on a very first visit nothing is saved yet (null), so start with the seed flowers. Add
// any flowers planted in the meantime, then save.
function gardenAlone() {
  mode = 'alone';
  let records = store.load();
  if (records === null) records = seedFlowers();
  garden.setFlowers([...records.map((r) => new Flower(r)), ...early.splice(0)]);
  save();
}

// WIRING: here the main parts are built. Each is handed "callbacks": functions it should call
// when something happens, a bit like leaving your phone number and saying "call me when the
// parcel arrives". That way the garden doesn't need to know anything about the studio, or the
// other way round: main.js connects them.

// ---------- wiring ----------

// THE GARDEN (js/garden.js) gets the canvas to paint on, plus two callbacks:
// - onTend: someone pressed a flower without dragging it. Its withering is paused, and the studio
//   opens showing what's left of it, ready to be drawn into.
// - onChange: flowers were planted, moved, removed or withered away (handled by changed(),
//   above).
// settle() updates which parts of the page may respond (see further down).
const garden = new Garden(document.getElementById('garden'), {
  onTend(flower) {
    const now = Date.now();
    flower.pause(now); // tending holds back the withering
    studio.open(flower, flower.remaining(now));
    settle();
  },
  onChange: changed,
});

// THE STUDIO (js/studio.js), the drawing sheet, gets three callbacks:
// - onPlant: the shovel was pressed. A new drawing becomes a new flower. A tended flower gets its
//   new drawing and a fresh life (flower.tend) and the room is told; if its drawing was cleared
//   away entirely, the flower is removed.
// - onLeave: the X was pressed. The paused flower's clock starts again (resume), shifted on so
//   that the time spent looking at it doesn't count, and the room gets the corrected clock.
// - onKeep: the book was pressed. The drawing is copied into the album and the flower leaves the
//   garden: it has been "picked". Answering false tells the studio it didn't work (album full).
const studio = new Studio({
  onPlant(pixels, colors, flower) {
    settle();
    if (!flower) {
      garden.plant(pixels, colors);
      return;
    }
    if (!pixels.some((v) => v)) {
      garden.remove(flower);
      return;
    }
    flower.tend(pixels, colors, Date.now());
    redrawn(flower);
  },
  onLeave(flower) {
    settle();
    if (!flower) return;
    flower.resume(Date.now());
    // the time spent tending it doesn't count, for anyone
    if (mode === 'shared') room.flowers.patch({ [flower.id]: { tendedAt: flower.tendedAt } });
  },
  // keeping a flower picks it: into the album, out of the garden
  onKeep(pixels, colors, flower) {
    if (!album.add(pixels, colors)) return false;
    garden.remove(flower);
    return true;
  },
});

// THE ALBUM (js/album.js): when it opens or closes, settle() makes the garden behind it stop or
// start responding.
const album = new Album({ onOpen: () => settle(), onClose: () => settle() });

// The pencil in the dock opens an empty studio (null: this isn't an existing flower).
document.getElementById('draw').addEventListener('click', () => {
  studio.open(null);
  settle();
});

// Start connecting to the shared garden now; everything below carries on in the meantime.
joinRoom();

// In other words: if the lifespan is changed in dev mode (say from 10 minutes to an hour), every
// flower should stay exactly as withered as it is now, not suddenly jump. So for each flower,
// work out how far through its life it is with the old lifespan (progress, 0 to 1), then move its
// starting time so that it sits at the same progress with the new lifespan. onSettings(...) makes
// this run every time any setting changes. Afterwards, if the change was made here rather than
// received from the room, the new withering settings go to the room so everybody adopts them.

// When the withering speed is changed here, every flower keeps how far along
// it is, for everyone. (A change from the room comes with the flowers' clocks
// already moved by whoever made it.)
let lastLifespan = lifespanMs();
onSettings(() => {
  applyLook();
  const next = lifespanMs();
  if (next !== lastLifespan && !fromTheRoom) {
    const now = Date.now();
    for (const f of garden.flowers) {
      const at = f.pausedAt ?? now;
      const progress = (at - f.tendedAt) / lastLifespan;
      f.tendedAt = at - progress * next;
    }
    if (mode === 'shared') room.flowers.patch(Object.fromEntries(garden.flowers.map((f) => [f.id, { tendedAt: f.pausedAt == null ? f.tendedAt : f.tendedAt + (now - f.pausedAt) }])));
    else save();
  }
  lastLifespan = next;
  if (mode === 'shared' && !fromTheRoom) {
    const mine = witheringOf(settings);
    const theirs = room.withering.get();
    if (WITHERING.some((k) => mine[k] !== theirs[k])) room.withering.set(mine);
  }
});

// Apply the background and grain once at the start, build the dev panel (handing it the three
// actions it can trigger), and create the bee that replaces or follows the mouse pointer.
applyLook();
new DevPanel({ exportAlbum: () => album.downloadPng(), clearGarden, clearAlbum: () => album.clear() });
const bee = new Bee();

// "pagehide" happens when the tab is closed or left: save one last time (this only matters when
// gardening alone).

// keep the stored state fresh if the tab is closed mid-tend
window.addEventListener('pagehide', save);

// ADDRESSES AND PLACES: the part after # in the web address says where you are. The site's plain
// address is the gate, #garden is the garden, #tree is the tree. Using real addresses means the
// browser's back and forward buttons walk you between places, and a link can lead straight into
// one. history.pushState changes the address without reloading the page.

// ---------- the world ----------

// Three places, joined up: the gate (the way in), the garden, and the tree at
// the back of it. The gate and the tree are laid over the garden, growing in
// when you go to them and withering away when you leave (scene.js). Each place
// has its own address, so the browser's back and forward walk between them:
// the gate is the bare address, the others are #garden and #tree. /#draw opens
// straight into the studio and /#album into the album, both in the garden.

// dock: the two icons in the bottom right corner.
const dock = document.querySelector('.dock');
// the garden goes on to the right, on a narrow screen: said once, on the way in
const hint = new ScrollHint(document.getElementById('scroll-hint'), garden);
// Whenever the garden is scrolled sideways, tell the hint (so it can go away) and the bee (so on
// a phone it turns to face the way you're scrolling).
garden.onScroll = (by) => {
  hint.scrolled();
  bee.scrolled(by); // on a phone, the bee turns to face the way you're going
};
// ways: the invisible keyboard buttons for the gate and the tree in the garden.
const ways = document.querySelector('.places');

// The two places laid over the garden: the gate (Intro) and the tree (TreeScene). Each is told
// what to do when you leave it: go back to the garden.
const intro = new Intro(document.getElementById('intro'), { onEnter: () => go('garden') });
const tree = new TreeScene(document.getElementById('tree'), { onBack: () => go('garden') });
const scenes = { gate: intro, tree };

// The gate and the tree as seen from inside the garden (small pictures at the back,
// js/places.js). Once their pictures have loaded ("ready"), the garden is asked to draw them.
// Pressing them calls go('tree') or go('gate').
const toTree = new TreePlace(document.getElementById('to-tree'), () => go('tree'));
const toGate = new GatePlace(document.getElementById('to-gate'), () => go('gate'));
for (const place of [toTree, toGate]) place.ready.then(() => garden.addPlace(place), () => {});

// placeOf turns the end of an address (#tree, #garden...) into a place name; anything unknown
// counts as the gate. addressOf does the reverse.
const placeOf = (hash) => (hash === '#tree' ? 'tree' : ['#garden', '#draw', '#album'].includes(hash) ? 'garden' : 'gate');
const addressOf = (place) => (place === 'gate' ? location.pathname + location.search : `#${place}`);

// here: the place we're in right now, read from the address the visitor arrived with.
let here = placeOf(location.hash);

// settle() decides what may respond to the pointer. The garden only reacts when we're in it and
// neither the studio nor the album is open over it. "inert" makes part of the page completely
// unclickable and unreachable by keyboard.

// The garden only answers when it's the place you're in and nothing's open on it.
function settle() {
  const inGarden = here === 'garden';
  garden.active = inGarden && !studio.isOpen && !album.isOpen;
  dock.inert = !inGarden;
  ways.inert = !inGarden;
}

// go(place) moves to another place: record the new address (unless we're answering the back
// button), tell the target scene to grow in and the others to wither away, update what's
// clickable, and, arriving in the garden, maybe show the scroll hint. The last line puts the
// keyboard's focus back on the gate or tree button you left by, so keyboard users don't lose
// their place.
function go(place, { remember = true } = {}) {
  if (place === here) return;
  const from = here;
  here = place;
  if (remember) history.pushState(null, '', addressOf(place));
  for (const [name, scene] of Object.entries(scenes)) {
    if (name === place) scene.show();
    else scene.hide();
  }
  settle();
  if (place === 'garden') hint.show(1600); // once the gate has withered away
  // back in the garden by keyboard: carry on from the way you went out
  if (place === 'garden') ({ tree: toTree, gate: toGate })[from]?.button.focus({ preventScroll: true });
}

// "popstate" happens when the browser's back or forward button is used: go to the place in the
// new address, without adding yet another history entry. ("addEventListener" means "when this
// happens, run this".)
window.addEventListener('popstate', () => go(placeOf(location.hash), { remember: false }));

// Arriving: show the right place instantly (no growing in), hide the others. #draw and #album
// open the studio or the album straight away.

// where this visit starts
for (const [name, scene] of Object.entries(scenes)) {
  if (name === here) scene.show({ instant: true });
  else scene.hide({ instant: true });
}
if (location.hash === '#draw') studio.open(null);
else if (location.hash === '#album') album.open();
settle();
if (here === 'garden') hint.show(800);

// These make the main parts reachable from the browser's developer console (a tool for
// programmers), handy for testing. Visitors never notice them.

// handy for poking at the garden from the console
window.__garden = garden;
window.__studio = studio;
window.__album = album;
window.__go = go;
