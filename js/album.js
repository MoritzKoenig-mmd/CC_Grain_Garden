// WHAT THIS FILE IS: album.js runs the album, the pop up listing every flower anyone has picked
// ("kept") from the garden, newest first, each with its number and date. Kept flowers never
// wither and can't be taken out again. The album is shared like the garden: kept flowers go into
// the online room, so everyone's album shows the same flowers. Each browser also keeps its own
// copy, as a backup for when the room can't be reached. From dev mode, the whole album can also
// be exported as one tall PNG picture.
import { ART, DETAIL, toRgbTable, toNeon } from './config.js';
import * as store from './store.js';
import { settings, onSettings } from './settings.js';
import { drawFrame } from './deco.js';

// The album: a pop-up over the garden like the drawing sheet, with a stream of
// paper running off the top and bottom of the screen and every kept flower
// laid down it, newest first. Kept flowers are picked from the garden (they
// leave it), never wither here and are there for good: nothing in the album
// can be taken out again. Each is cropped to its drawing but drawn at one shared
// pixel size, so a small flower stays small next to a big one.
//
// The album is everyone's: in the shared garden its flowers live in the room
// (js/shared.js), so a flower kept by anyone shows up in every album, open ones
// included. Each browser also keeps a copy of the flowers kept in it; that's
// the album it shows when the room can't be reached, and anything kept while
// out of reach goes into the shared album the next time the room is there.
// Flowers are numbered in the order they were kept, across everyone.

// A kept flower as the room or this browser has it, checked; null if it's unreadable.
// entryOf(r): check that a kept flower record is complete and sensible (an id, pixels, a date, a
// box of four whole numbers, a list of colours) and return a tidy copy, or null if it's
// unreadable. Flowers kept at another fineness are resized to this page's grid and their box
// worked out again.
function entryOf(r) {
  if (!r || typeof r.id !== 'string' || typeof r.pixels !== 'string' || !Number.isFinite(r.keptAt)) return null;
  if (!Array.isArray(r.box) || r.box.length !== 4 || !r.box.every(Number.isInteger)) return null;
  if (!Array.isArray(r.colors) || !r.colors.every((c) => typeof c === 'string')) return null;
  // (flowers kept before the colours went neon are shown in neon too)
  const e = { id: r.id, keptAt: r.keptAt, colors: toNeon(r.colors), box: [...r.box], size: ART, pixels: r.pixels };
  // kept on a grid of another fineness (see DETAIL in js/config.js): resampled to this one
  const size = store.sizeOf(r);
  if (size !== ART) {
    const pixels = store.decodeGrid(r.pixels, size);
    e.box = boxOf(pixels);
    if (!e.box) return null;
    e.pixels = store.encode(pixels);
  }
  return e;
}

// dateLabel(ms): a date such as "4 dec" (day first, short month name, lower case).
const dateLabel = (ms) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toLowerCase();

// boxOf(pixels): the bounding box of the painted pixels (like #measure in flower.js), used to
// crop each kept flower so no empty paper surrounds it.

// Bounding box of the drawn pixels: [x0, y0, x1, y1], or null if empty.
function boxOf(pixels) {
  let x0 = ART, y0 = ART, x1 = -1, y1 = -1;
  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue;
    const x = i % ART, y = (i / ART) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1, y1];
}

// imageOf(entry): unpack a kept flower's pixels and paint just the part inside its box into a
// picture, in its colours.

// A kept flower's drawing, cropped to its box, as ImageData.
function imageOf(entry) {
  const [x0, y0, x1, y1] = entry.box;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const pixels = store.decode(entry.pixels, ART * ART);
  const rgb = toRgbTable(entry.colors);
  const img = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = pixels[(y + y0) * ART + x + x0];
      if (!v) continue;
      const c = rgb[v];
      const j = (y * w + x) * 4;
      img.data[j] = c[0];
      img.data[j + 1] = c[1];
      img.data[j + 2] = c[2];
      img.data[j + 3] = 255;
    }
  }
  return img;
}

// EXPORT_PX: how many picture pixels one drawing pixel becomes in the exported PNG (3 per BASE
// pixel). EXPORT_W: the PNG's width, chosen so a whole drawing fills 55% of it.

// The exported PNG: one art px is EXPORT_PX image px (a whole number, about 3
// per BASE px, so every grain comes out the same size), and the strip is as
// wide as on screen relative to the drawings (a whole drawing fills 55% of it).
const EXPORT_PX = Math.max(1, Math.round(3 / DETAIL));
const EXPORT_W = Math.round((ART * EXPORT_PX) / 0.55);

export class Album {
  // The constructor finds the album's elements and adds two helpers: the frame layer, where
  // deco.js paints the paper and its yellow line, and an invisible "probe" used to measure how
  // big one drawing pixel is on screen. It applies the layout settings and shows this browser's
  // copy of the album until the room is there. A ResizeObserver repaints the frame whenever the
  // paper changes size (more flowers, a resized window).
  constructor({ onOpen, onClose }) {
    this.onOpen = onOpen;
    this.onClose = onClose;
    this.el = document.getElementById('album'); // also what scrolls
    this.list = this.el.querySelector('.kept');
    this.empty = this.el.querySelector('.album-empty');
    this.openBtn = document.getElementById('album-open');
    this.closeBtn = document.getElementById('album-close');
    // the paper and the sprayed line round it (js/deco.js), behind the flowers
    this.stream = this.el.querySelector('.stream');
    this.title = this.el.querySelector('.stream-title');
    this.frame = document.createElement('div');
    this.frame.className = 'album-frame';
    this.frame.setAttribute('aria-hidden', 'true');
    this.stream.prepend(this.frame);
    // measures one art px (the album's --px) in css px
    this.probe = document.createElement('div');
    this.probe.className = 'album-probe';
    this.el.append(this.probe);
    this.#applyLayout();
    onSettings(() => this.#applyLayout());
    // the paper grows with every flower and follows the screen and the columns
    new ResizeObserver(() => this.isOpen && this.#drawFrame()).observe(this.stream);
    this.room = null; // the shared album, once the room is there (useRoom)
    this.entries = [];
    this.shown = ''; // which flowers the open album shows, so it's only redrawn when that changes
    this.#setEntries(store.loadAlbum());

    // An IntersectionObserver reports when an element comes near the visible area. Each kept
    // flower is only painted once it scrolls within 800 pixels of the screen, so even a long
    // album opens quickly.

    // paint flowers only as they scroll near, so a long album stays light
    this.observer = new IntersectionObserver(
      (seen) => {
        for (const { isIntersecting, target } of seen) {
          if (!isIntersecting) continue;
          this.observer.unobserve(target);
          this.#paint(target, target.entry);
        }
      },
      { root: this.el, rootMargin: '800px 0px' },
    );

    // Buttons: the book opens the album, the X closes it, and so does the Escape key.
    this.openBtn.addEventListener('click', () => this.open());
    this.closeBtn.addEventListener('click', () => this.close());
    window.addEventListener('keydown', (e) => {
      if (this.isOpen && e.key === 'Escape' && !e.target.closest?.('#dev')) this.close();
    });
  }

  // #applyLayout(): read the album settings from dev mode and hand them to the stylesheet as CSS
  // variables (--cols, --gap, --title-space), which style.css uses to lay out the grid.

  // From dev mode: how many columns the flowers are laid out in (the stream
  // widens to hold them), and the gap above and below the paper.
  #applyLayout() {
    const n = Math.min(6, Math.max(1, Math.round(settings.albumColumns) || 1));
    this.el.style.setProperty('--cols', n);
    this.el.dataset.cols = n;
    const gap = Number.isFinite(settings.albumGap) ? Math.max(0, settings.albumGap) : 15;
    this.el.style.setProperty('--gap', `${gap}px`);
    const room = Number.isFinite(settings.albumTitleSpace) ? Math.max(0, settings.albumTitleSpace) : 63;
    this.el.style.setProperty('--title-space', `${room}px`);
    if (this.isOpen) this.#drawFrame();
  }

  // #drawFrame(): measure the paper (its width and height, one drawing pixel's size, and exactly
  // where the word "album" sits) and ask deco.js to paint the paper and its line for that size.
  // "key" combines all those measurements; if none has changed since last time, nothing is
  // repainted.

  // Spray the frame for the paper as it is now. (Layout sizes, not on-screen
  // ones: the paper is still rising into place when the album opens.)
  #drawFrame() {
    const px = this.probe.offsetWidth / 1000;
    const width = this.stream.offsetWidth;
    const height = this.stream.offsetHeight;
    // the word itself, not its line: where the frame leaves its gap
    const words = document.createRange();
    words.selectNodeContents(this.title);
    const r = words.getBoundingClientRect();
    const s = this.stream.getBoundingClientRect();
    const k = s.width / width || 1; // (in case the paper is scaled as it rises in)
    const title = { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
    if (!px || !width || !height) return;
    const key = [width, height, px, title.x, title.y, title.w, title.h].join('|');
    if (key === this.frameKey) return;
    this.frameKey = key;
    drawFrame(this.frame, width, height, title, px);
  }

  get isOpen() {
    return !this.el.hidden;
  }

  // open(): build the list, show the album, paint the frame, scroll to the top, tell main.js, and
  // put the keyboard focus on the close button.
  open() {
    this.#render();
    this.el.hidden = false;
    this.#drawFrame();
    this.el.scrollTop = 0;
    this.onOpen();
    this.closeBtn.focus({ preventScroll: true });
  }

  #updateEmpty() {
    const n = this.entries.length;
    this.empty.hidden = n > 0;
  }

  close() {
    this.el.hidden = true;
    this.onClose();
  }

  // useRoom(room): called by main.js once the shared room is there. Flowers kept in this browser
  // while it was offline (not yet marked "shared") go to the room first and are then marked. From
  // then on the album shows the room's contents and updates whenever they change.

  // Share the album: from now on it's the room's (`room` is a keyed channel,
  // js/shared.js). Flowers kept in this browser that the room hasn't had yet
  // go in first.
  useRoom(room) {
    this.room = room;
    const own = store.loadAlbum();
    const fresh = own.filter((e) => !e.shared).map(entryOf).filter(Boolean);
    if (fresh.length) {
      room.putMany(fresh);
      store.saveAlbum(own.map((e) => ({ ...e, shared: true })));
    }
    room.onChange((records) => this.#setEntries(Object.values(records)));
    this.#setEntries(Object.values(room.get()));
  }

  // #setEntries(list): set the album's contents. Check every record, drop duplicates (a Map keyed
  // by id holds one per id), sort oldest first by the moment it was kept, and number them 1, 2,
  // 3... If the album is open and the list changed (someone else just kept a flower), rebuild it,
  // and if you had scrolled down, scroll on by as much as the list grew, so what you were looking
  // at doesn't jump.

  // The album is now `list` (in any order, duplicates and unreadable ones left out).
  #setEntries(list) {
    const byId = new Map();
    for (const r of list) {
      const e = entryOf(r);
      if (e) byId.set(e.id, e);
    }
    this.entries = [...byId.values()].sort((a, b) => a.keptAt - b.keptAt || (a.id < b.id ? -1 : 1));
    this.entries.forEach((e, i) => (e.no = i + 1));
    if (this.isOpen && this.#key() !== this.shown) {
      // someone kept a flower while it's open: it appears at the top, and what
      // was being looked at stays where it was
      const before = this.list.offsetHeight;
      this.#render();
      if (this.el.scrollTop > 0) this.el.scrollTop += this.list.offsetHeight - before;
    }
  }

  // #key(): all the ids in order, joined into one piece of text: a quick way to tell whether the
  // list has changed.
  #key() {
    return this.entries.map((e) => e.id).join(',');
  }

  // clear(): from dev mode. Empties the shared album and this browser's copy.

  // Empty the album: everyone's in the shared garden, and this browser's copy.
  clear() {
    if (this.room) this.room.clear();
    store.saveAlbum([]);
    this.#setEntries([]);
  }

  // add(pixels, colors): keep a drawing. Crop it to its box, give it an id and the current time,
  // compress its pixels, save it in this browser's copy and send it to the room. Answers false if
  // it couldn't be kept anywhere.

  // Keep a copy of a drawing. Returns false if it couldn't be kept anywhere.
  add(pixels, colors) {
    const box = boxOf(pixels);
    if (!box) return false;
    const entry = {
      id: Math.random().toString(36).slice(2, 10),
      keptAt: Date.now(),
      colors: [...colors],
      box,
      size: ART, // the grid it's drawn on
      pixels: store.encode(pixels),
    };
    // this browser's copy (with its number, as albums from before sharing had)
    const own = store.loadAlbum();
    const saved = store.saveAlbum([...own, { ...entry, no: own.length + 1, shared: !!this.room }]);
    if (this.room) this.room.put(entry);
    else if (!saved) return false;
    this.#setEntries([...this.entries, entry]);
    // Restart the "bump" animation on the album icon: removing its class, reading offsetWidth
    // (which forces the browser to update the page layout) and adding the class again makes the
    // animation play from the start once more.

    // the album word hops once the sheet has flown into it
    this.openBtn.classList.remove('bump');
    void this.openBtn.offsetWidth;
    this.openBtn.classList.add('bump');
    return true;
  }

  // #render(): rebuild the list, newest first (going through the entries backward). Each flower's
  // canvas is registered with the IntersectionObserver, so it gets painted as it scrolls into
  // view.
  #render() {
    this.observer.disconnect();
    const items = [];
    for (let i = this.entries.length - 1; i >= 0; i--) items.push(this.#item(this.entries[i]));
    this.list.replaceChildren(...items);
    this.shown = this.#key();
    this.#updateEmpty();
  }

  // #item(entry): build one album entry: a list item holding a canvas exactly the size of the
  // cropped drawing (enlarged with hard edges by the stylesheet) and its caption, "no. 12 · 4
  // dec". --w tells the stylesheet its width, so every flower shares one pixel size and a small
  // flower stays small next to a big one.
  #item(entry) {
    const [x0, y0, x1, y1] = entry.box;
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const label = `no. ${entry.no} · ${dateLabel(entry.keptAt)}`;

    const li = document.createElement('li');
    li.className = 'kept-flower';

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.style.setProperty('--w', w / DETAIL); // its width in the album's (BASE) px
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `kept flower ${label}`);
    canvas.entry = entry;
    this.observer.observe(canvas);

    const caption = document.createElement('p');
    caption.className = 'kept-label';
    caption.textContent = label;

    li.append(canvas, caption);
    return li;
  }

  // #paint: put the flower's picture onto its canvas.
  #paint(canvas, entry) {
    canvas.getContext('2d').putImageData(imageOf(entry), 0, 0);
  }

  // exportPng(): build the whole album as one tall picture:
  // 1. wait until the handwriting font is ready at the right sizes, and load the paper strip
  //    picture;
  // 2. measure every flower and caption to work out the total height;
  // 3. make a canvas that size, fill it with the background and repeat the paper strip down it;
  // 4. write the title, then each flower and its caption, alternately a little left and right, as
  //    if laid down by hand;
  // 5. turn the canvas into a PNG file (a "Blob" is a chunk of file data).

  // The whole album as one tall PNG, laid out like the stream: newest first,
  // on the paper strip, one art px drawn as EXPORT_PX image px. Resolves to a Blob.
  async exportPng() {
    const k = EXPORT_W / 460; // image px per css px of the on-screen stream
    const hand = getComputedStyle(document.documentElement).getPropertyValue('--hand').trim() || 'sans-serif';
    const titleFont = `700 ${30 * k}px ${hand}`;
    const labelFont = `700 ${20 * k}px ${hand}`;
    await Promise.all([document.fonts.load(titleFont, 'album'), document.fonts.load(labelFont, 'no. 0')]);
    const strip = new Image();
    strip.src = 'img/strip.png';
    await strip.decode();

    const measure = document.createElement('canvas').getContext('2d');
    const items = [...this.entries].reverse().map((entry) => {
      const label = `no. ${entry.no} · ${dateLabel(entry.keptAt)}`;
      measure.font = labelFont;
      const [x0, y0, x1, y1] = entry.box;
      const w = (x1 - x0 + 1) * EXPORT_PX;
      const h = (y1 - y0 + 1) * EXPORT_PX;
      return { entry, label, w, h, lw: measure.measureText(label).width };
    });

    const titleH = 30 * k * 1.4;
    const labelH = 20 * k * 1.4 + 10 * k; // the caption plus its gap and margin
    const gap = 44 * k;
    let height = 72 * k + titleH + 28 * k;
    height += items.reduce((sum, it) => sum + it.h + labelH, 0) + gap * Math.max(0, items.length - 1);
    height = Math.ceil(height + 120 * k);

    const c = document.createElement('canvas');
    c.width = EXPORT_W;
    c.height = height;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = settings.background;
    ctx.fillRect(0, 0, c.width, c.height);
    const tileH = Math.round((EXPORT_W * strip.naturalHeight) / strip.naturalWidth);
    for (let y = 0; y < height; y += tileH) ctx.drawImage(strip, 0, y, EXPORT_W, tileH);

    // text(...) writes a line of words with the spray filter from index.html, centred on x.

    // the words get the same sprayed edge as on screen, where the browser can
    const text = (str, font, color, x, y) => {
      ctx.save();
      ctx.filter = 'url(#spray)';
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(str, x, y);
      ctx.restore();
    };

    const mid = EXPORT_W / 2;
    let y = 72 * k;
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#2a2530';
    text('album', titleFont, ink, mid, y);
    y += titleH + 28 * k;
    items.forEach((it, i) => {
      // odd ones lean left, even ones right, as in the stream
      const cx = mid + (i % 2 ? 1 : -1) * 0.08 * Math.max(it.w, it.lw);
      const art = document.createElement('canvas');
      art.width = it.w / EXPORT_PX;
      art.height = it.h / EXPORT_PX;
      art.getContext('2d').putImageData(imageOf(it.entry), 0, 0);
      ctx.drawImage(art, Math.round(cx - it.w / 2), Math.round(y), it.w, it.h);
      y += it.h + 10 * k;
      text(it.label, labelFont, '#6f6a76', cx, y);
      y += 20 * k * 1.4 + gap;
    });

    return new Promise((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('could not make the png'))), 'image/png'),
    );
  }

  // downloadPng(): make the PNG, then start a download: create a temporary invisible link to it,
  // click it, remove it, and a second later free the memory.

  // Export the album and hand it to the browser as a download.
  async downloadPng() {
    const blob = await this.exportPng();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `grain-garden-album-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
