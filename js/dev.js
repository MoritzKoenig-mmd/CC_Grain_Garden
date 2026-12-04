// WHAT THIS FILE IS: dev.js builds the hidden settings panel ("dev mode") the makers use to tune
// the piece: background, bee, withering speed, drawing tools, colours, brushes, album layout,
// plus buttons to export or clear everything. Visitors never see it. Open it with ?dev in the
// address or Shift and D. Every control calls update(...) from settings.js, which saves the value
// and tells the rest of the page to react straight away. Most of this file builds the panel's
// controls one by one.

// Dev mode: a settings panel. Open with ?dev in the address, or Shift+D.

import { settings, update, reset, sprayFringe, sprayRangeOf } from './settings.js';
import { sprayStamp, sprayLine, bufferToImage } from './brush.js';
import { toRgbTable, ART, DETAIL, DETAILS, BASE } from './config.js';

// The lifespan slider is "logarithmic": each step multiplies rather than adds, so one slider can
// cover 15 seconds to 7 days and still be precise at the short end. toSlider and fromSlider
// convert between minutes and the slider's position (0 to 1000).

// Lifespan slider is logarithmic: 15 seconds … 7 days.
const MIN_MIN = 0.25;
const MAX_MIN = 7 * 24 * 60;
const toSlider = (m) => Math.round((1000 * Math.log(m / MIN_MIN)) / Math.log(MAX_MIN / MIN_MIN));
const fromSlider = (v) => MIN_MIN * Math.pow(MAX_MIN / MIN_MIN, v / 1000);

// humanTime(min): write a duration readably, in seconds, minutes, hours or days.
function humanTime(min) {
  if (min < 1) return `${Math.round(min * 60)} s`;
  if (min < 60) return `${+min.toFixed(min < 10 ? 1 : 0)} min`;
  if (min < 1440) return `${+(min / 60).toFixed(1)} h`;
  return `${+(min / 1440).toFixed(1)} d`;
}

// loadPos and savePos: remember where the panel was dragged to, in localStorage.

// Where the panel was dragged to, kept per browser. Nothing stored: it sits
// at the top left, as the stylesheet puts it.
const POS_KEY = 'grain-garden/dev-pos';
function loadPos() {
  try {
    const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
  } catch {
    return null;
  }
}
function savePos(p) {
  try {
    if (p) localStorage.setItem(POS_KEY, JSON.stringify(p));
    else localStorage.removeItem(POS_KEY);
  } catch {}
}

// randomHex(): a random colour code, for the "+ colour" button.
const randomHex = () => '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');

// el(tag, attrs, ...kids): a little helper that builds page elements in code. el('button', {
// class: 'x', onclick: fn }, 'label') creates a button with that class, that click action and
// that text. Attributes starting with "on" become event listeners.
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
}

// sure(label, what, action): a safety button for things that can't be undone. The first click
// only changes its text to "sure? click again..."; a second click within 3 seconds does it.

// A button for something that can't be undone: the first click asks (in the
// button itself, no browser dialog), a second one within a few seconds does it.
const SURE_MS = 3000;
function sure(label, what, action) {
  let armed = null;
  const btn = el(
    'button',
    {
      type: 'button',
      class: 'dev-add dev-danger',
      title: `removes ${what}`,
      disabled: !action,
      onclick: () => {
        if (!armed) {
          btn.textContent = `sure? click again to ${label}`;
          btn.classList.add('armed');
          armed = setTimeout(disarm, SURE_MS);
          return;
        }
        disarm();
        action();
        btn.textContent = `${label}: done`;
        setTimeout(() => (btn.textContent = label), 1500);
      },
    },
    label,
  );
  const disarm = () => {
    clearTimeout(armed);
    armed = null;
    btn.textContent = label;
    btn.classList.remove('armed');
  };
  return btn;
}

// brushPreview(r, range): a small canvas showing three puffs of a brush, so you can see its size
// and texture.

// A dab of brush r (in BASE px), at this page's fineness.
function brushPreview(r, range) {
  const size = Math.round(40 * DETAIL);
  const c = el('canvas', { width: size, height: size, class: 'dev-brush' });
  const buf = new Uint8Array(size * size);
  for (let i = 0; i < 3; i++) sprayStamp(buf, size, size / 2 - 0.5, size / 2 - 0.5, r * DETAIL, 1, Math.random, sprayFringe(range));
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  bufferToImage(buf, img, toRgbTable(['#2a2530']));
  ctx.putImageData(img, 0, 0);
  return c;
}

// strokePreview(colors): a test canvas with one wavy stroke per brush, in the palette's colours.

// A test sheet: one wavy stroke per brush, drawn at about the size the garden
// shows them, so the grain can be judged as it will look.
const STRIP_W = 140; // BASE px
function strokePreview(colors) {
  const w = Math.round(STRIP_W * DETAIL);
  const lane = 30; // BASE px per brush
  const n = Math.max(1, settings.brushes.length);
  const h = Math.round(lane * n * DETAIL);
  const c = el('canvas', { width: w, height: h, class: 'dev-strokes', style: `aspect-ratio: ${w} / ${h}` });
  const buf = new Uint8Array(w * h);
  settings.brushes.forEach((r, i) => {
    const fringe = sprayFringe(sprayRangeOf(i));
    const cy = (lane * (i + 0.5)) * DETAIL;
    let last = null;
    for (let k = 0; k <= 40; k++) {
      const t = k / 40;
      const x = (12 + t * (STRIP_W - 24)) * DETAIL;
      const y = cy + Math.sin(t * Math.PI * 2.2 + i) * 6 * DETAIL;
      if (last) sprayLine(buf, w, last[0], last[1], x, y, r * DETAIL, (i % colors.length) + 1, Math.random, fringe, h);
      last = [x, y];
    }
  });
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  bufferToImage(buf, img, toRgbTable(colors));
  ctx.putImageData(img, 0, 0);
  return c;
}

export class DevPanel {
  // The constructor receives the three actions main.js offers (export the album, clear the
  // garden, clear the album), and connects the dev button, the dragging and the keyboard: Shift
  // and D toggle the panel, Escape closes it. With ?dev in the address it opens straight away.
  constructor({ exportAlbum, clearGarden, clearAlbum } = {}) {
    this.exportAlbum = exportAlbum;
    this.clearGarden = clearGarden;
    this.clearAlbum = clearAlbum;
    this.el = document.getElementById('dev');
    this.toggleBtn = document.getElementById('dev-toggle');
    this.toggleBtn.addEventListener('click', () => this.toggle());
    this.pos = loadPos();
    this.#bindDrag();
    window.addEventListener('resize', () => this.#place());

    window.addEventListener('keydown', (e) => {
      if (e.shiftKey && e.key.toLowerCase() === 'd' && !e.target.closest?.('input')) {
        e.preventDefault();
        this.toggleBtn.hidden = false;
        this.toggle();
      } else if (e.key === 'Escape' && !this.el.hidden && this.el.contains(document.activeElement)) {
        this.toggle(false);
      }
    });

    if (new URLSearchParams(location.search).has('dev')) {
      this.toggleBtn.hidden = false;
      this.toggle(true);
    }
  }

  // toggle(open): show or hide the panel; its contents are built afresh each time it opens.
  toggle(open = this.el.hidden) {
    this.el.hidden = !open;
    this.toggleBtn.setAttribute('aria-pressed', String(open));
    if (open) {
      this.render();
      this.#place();
    }
  }

  // #place(): put the panel where it was dragged to, kept on screen.

  // Put the panel where it was dragged to, kept fully on screen.
  #place() {
    if (!this.pos || this.el.hidden) return;
    const { width, height } = this.el.getBoundingClientRect();
    const x = Math.min(Math.max(0, this.pos.x), Math.max(0, innerWidth - width));
    const y = Math.min(Math.max(0, this.pos.y), Math.max(0, innerHeight - Math.min(height, 40)));
    this.el.style.left = `${x}px`;
    this.el.style.top = `${y}px`;
  }

  // #bindDrag(): pointer events on the panel's header move it; letting go saves the position;
  // double clicking resets it.

  // Drag the panel around by its header; double-click the header to send it
  // back to the top left.
  #bindDrag() {
    let grab = null;
    this.el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !e.target.closest('.dev-head') || e.target.closest('button')) return;
      const r = this.el.getBoundingClientRect();
      grab = { dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId };
      this.el.setPointerCapture(e.pointerId);
      this.el.classList.add('dragging');
      e.preventDefault();
    });
    this.el.addEventListener('pointermove', (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      this.pos = { x: e.clientX - grab.dx, y: e.clientY - grab.dy };
      this.#place();
    });
    const drop = (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      grab = null;
      this.el.classList.remove('dragging');
      savePos(this.pos);
    };
    this.el.addEventListener('pointerup', drop);
    this.el.addEventListener('pointercancel', drop);
    this.el.addEventListener('dblclick', (e) => {
      if (!e.target.closest('.dev-head') || e.target.closest('button')) return;
      this.pos = null;
      savePos(null);
      this.el.style.left = '';
      this.el.style.top = '';
    });
  }

  // render(): (re)build the whole panel from the current settings. First it prepares the pieces:
  // value labels ("output" elements that show a setting's current value), a general slider
  // builder, the colour rows, the brush rows with previews, and so on. At the end it puts them
  // all into the panel, section by section.
  render() {
    const s = settings;
    const rerender = () => this.render();

    const life = el('output', { class: 'dev-value' }, humanTime(s.lifespanMin));
    const pctLeft = (f) => `${Math.round(f * 100)}% left`;
    const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
    const fastAt = el('output', { class: 'dev-value' }, pctLeft(s.fastAt));
    const fastMs = el('output', { class: 'dev-value' }, secs(s.fastMs));
    const stemMs = el('output', { class: 'dev-value' }, secs(s.stemMs));
    const px = (v) => `${v} px`;
    const beeSize = el('output', { class: 'dev-value' }, px(s.beeSize));
    const beeOffset = el('output', { class: 'dev-value' }, px(s.beeOffset));
    const beeSmooth = el('output', { class: 'dev-value' }, s.beeSmooth ? `${s.beeSmooth.toFixed(2)} s` : 'off');
    // slider(label, title, attrs, value, out, onset): one row with a label, a range slider and
    // its value; moving the slider calls onset with the new number.

    // a slider row for one of the withering settings, showing its value in `out`
    const slider = (label, title, attrs, value, out, onset) =>
      el(
        'label',
        { class: 'dev-row', title },
        el('span', { class: 'dev-label' }, label),
        el('input', { type: 'range', ...attrs, value, 'aria-label': title, oninput: (e) => onset(Number(e.target.value)) }),
        out,
      );

    // colors: one row per palette colour: a colour picker, its hex code, and an × to remove it
    // (not available for the last colour).
    const colors = s.colors.map((hex, i) =>
      el(
        'div',
        { class: 'dev-row' },
        el('input', {
          type: 'color',
          value: hex,
          'aria-label': `colour ${i + 1}`,
          oninput: (e) => {
            const next = [...settings.colors];
            next[i] = e.target.value;
            e.target.nextElementSibling.textContent = e.target.value;
            update({ colors: next });
          },
        }),
        el('span', { class: 'dev-hex' }, hex),
        el(
          'button',
          {
            type: 'button',
            class: 'dev-x',
            'aria-label': 'remove colour',
            disabled: s.colors.length <= 1,
            onclick: () => {
              update({ colors: settings.colors.filter((_, k) => k !== i) });
              rerender();
            },
          },
          '×',
        ),
      ),
    );

    // the brush previews, redrawn when the spray settings change
    const previews = [];
    const strokeColors = () => (settings.colors.length ? settings.colors : ['#2a2530']);
    const strokes = el('div', { class: 'dev-strokes-wrap', title: 'a test stroke with each brush, at about garden size (click to spray again)' }, strokePreview(strokeColors()));
    const redrawStrokes = () => strokes.replaceChildren(strokePreview(strokeColors()));
    strokes.addEventListener('click', redrawStrokes);
    const redrawPreviews = () => {
      previews.forEach(({ wrap, i }) => wrap.replaceChildren(brushPreview(settings.brushes[i], sprayRangeOf(i))));
      redrawStrokes();
    };
    const sprayAmount = el('output', { class: 'dev-value' }, `${(s.sprayAmount * 100).toFixed(1)}%`);
    const albumColumns = el('output', { class: 'dev-value' }, String(s.albumColumns));
    const albumGap = el('output', { class: 'dev-value' }, `${s.albumGap} px`);
    const albumTitleSpace = el('output', { class: 'dev-value' }, `${s.albumTitleSpace} px`);
    // a slider for one value of the album words' spray
    const textSpray = (key, label, title, attrs, show) => {
      const out = el('output', { class: 'dev-value' }, show(s.textSpray[key]));
      return slider(label, title, attrs, s.textSpray[key], out, (v) => {
        update({ textSpray: { ...settings.textSpray, [key]: v } });
        out.textContent = show(v);
      });
    };
    const fixed = (n) => (v) => v.toFixed(n);
    const times = (v) => `${v.toFixed(2)}×`;
    // every brush's spray range, filled in for brushes that don't have one yet
    const ranges = () => settings.brushes.map((_, k) => sprayRangeOf(k));

    // brushes: for each brush, a preview, a size slider and an × to remove it, with a slider
    // underneath for how far its spray reaches.
    const brushes = s.brushes.map((r, i) => {
      const val = el('output', { class: 'dev-value' }, r.toFixed(1));
      const prev = el('span', { class: 'dev-brush-wrap' }, brushPreview(r, sprayRangeOf(i)));
      previews.push({ wrap: prev, i });
      const rangeVal = el('output', { class: 'dev-value' }, times(sprayRangeOf(i)));
      const rangeRow = slider('spray range', `how far brush ${i + 1}'s spray reaches from a stroke, in brush radii`, { min: 20, max: 200, step: 1 }, Math.round(sprayRangeOf(i) * 100), rangeVal, (v) => {
        const next = ranges();
        next[i] = v / 100;
        update({ sprayRanges: next });
        rangeVal.textContent = times(v / 100);
        prev.replaceChildren(brushPreview(settings.brushes[i], v / 100));
        redrawStrokes();
      });
      rangeRow.classList.add('dev-sub');
      const sizeRow = el(
        'div',
        { class: 'dev-row' },
        prev,
        el('input', {
          type: 'range',
          min: 1,
          max: 16,
          step: 0.2,
          value: r,
          'aria-label': `brush ${i + 1} radius`,
          oninput: (e) => {
            const v = Number(e.target.value);
            const next = [...settings.brushes];
            next[i] = v;
            update({ brushes: next });
            val.textContent = v.toFixed(1);
            prev.replaceChildren(brushPreview(v, sprayRangeOf(i)));
            redrawStrokes();
          },
        }),
        val,
        el(
          'button',
          {
            type: 'button',
            class: 'dev-x',
            'aria-label': 'remove brush',
            disabled: s.brushes.length <= 1,
            onclick: () => {
              update({
                brushes: settings.brushes.filter((_, k) => k !== i),
                sprayRanges: ranges().filter((_, k) => k !== i),
              });
              rerender();
            },
          },
          '×',
        ),
      );
      return el('div', { class: 'dev-brush-item' }, sizeRow, rangeRow);
    });

    // look(...): a slider for one of the brush texture settings, which also redraws the previews.

    // how the specks land, for every brush
    const look = (key, label, title, attrs, show) => {
      const out = el('output', { class: 'dev-value' }, show(s[key]));
      return slider(label, title, attrs, s[key], out, (v) => {
        update({ [key]: v });
        out.textContent = show(v);
        redrawPreviews();
      });
    };
    // fineness: the grain fineness slider. Changing it reloads the page, since the drawing grid's
    // size is fixed when the page loads (see config.js).

    // the fineness: the drawing grid is rebuilt on loading, so it reloads the page
    const fineOut = el('output', { class: 'dev-value' }, `${DETAIL}×`);
    const fineAt = Math.max(0, DETAILS.indexOf(s.detail));
    const fineness = el(
      'label',
      { class: 'dev-row', title: 'how fine the grain of every drawing is: each of the old pixels is split into this many per side (reloads the page)' },
      el('span', { class: 'dev-label' }, 'fineness'),
      el('input', {
        type: 'range',
        min: 0,
        max: DETAILS.length - 1,
        step: 1,
        value: fineAt,
        'aria-label': 'fineness',
        oninput: (e) => (fineOut.textContent = `${DETAILS[e.target.value]}×`),
        onchange: (e) => {
          update({ detail: DETAILS[e.target.value] });
          location.reload();
        },
      }),
      fineOut,
    );
    const fineNote = el('p', { class: 'dev-note' }, `drawings are ${ART}×${ART} px (${BASE} at 1×); changing it reloads the page`);

    // perRow(key, title): a pair of radio buttons, "per flower" or "per stroke".

    // per flower / per stroke switch for one setting key
    const perRow = (key, title) =>
      el(
        'div',
        { class: 'dev-row' },
        el('span', { class: 'dev-label' }, title),
        ...['flower', 'stroke'].map((value) =>
          el(
            'label',
            { class: 'dev-check' },
            el('input', {
              type: 'radio',
              name: key,
              value,
              checked: s[key] === value,
              onchange: () => update({ [key]: value }),
            }),
            `per ${value}`,
          ),
        ),
      );

    // Finally, fill the panel: a header (drag handle and close button), then one section per
    // topic, in the order they appear on screen.
    this.el.replaceChildren(
      el(
        'header',
        { class: 'dev-head' },
        el('strong', { title: 'drag to move · double-click to put back' }, 'dev'),
        el('button', { type: 'button', class: 'dev-x', 'aria-label': 'close', onclick: () => this.toggle(false) }, '×'),
      ),

      // Section: background colour and film grain.
      el(
        'section',
        {},
        el('h3', {}, 'background'),
        el(
          'div',
          { class: 'dev-row' },
          el('input', {
            type: 'color',
            value: s.background,
            'aria-label': 'background colour',
            oninput: (e) => {
              e.target.nextElementSibling.textContent = e.target.value;
              update({ background: e.target.value });
            },
          }),
          el('span', { class: 'dev-hex' }, s.background),
        ),
        el(
          'label',
          { class: 'dev-row' },
          el('span', { class: 'dev-label' }, 'grain'),
          el('input', {
            type: 'range',
            min: 0,
            max: 0.6,
            step: 0.01,
            value: s.grain,
            oninput: (e) => update({ grain: Number(e.target.value) }),
          }),
        ),
      ),

      // Section: the bee: its size, whether it follows the mouse's trail, how far behind it
      // flies, how smoothly.
      el(
        'section',
        {},
        el('h3', {}, 'bee'),
        slider('size', 'how wide the bee is', { min: 16, max: 160, step: 1 }, s.beeSize, beeSize, (v) => {
          update({ beeSize: v });
          beeSize.textContent = px(v);
        }),
        el(
          'label',
          { class: 'dev-check' },
          el('input', {
            type: 'checkbox',
            checked: s.beeFollow,
            onchange: (e) => {
              update({ beeFollow: e.target.checked });
              rerender();
            },
          }),
          'follow the trail of the mouse',
        ),
        slider('offset', 'how far behind the mouse, along its trail, the bee flies', { min: 0, max: 400, step: 1, disabled: !s.beeFollow }, s.beeOffset, beeOffset, (v) => {
          update({ beeOffset: v });
          beeOffset.textContent = px(v);
        }),
        slider('smoothing', 'how long the bee takes to catch up with its spot on the trail', { min: 0, max: 100, step: 1, disabled: !s.beeFollow }, Math.round(s.beeSmooth * 100), beeSmooth, (v) => {
          update({ beeSmooth: v / 100 });
          beeSmooth.textContent = v ? `${(v / 100).toFixed(2)} s` : 'off';
        }),
      ),

      // Section: withering: the lifespan, when the last petals speed up, and how long they and
      // the stem take. (These four are shared with everyone through the room, see main.js.)
      el(
        'section',
        {},
        el('h3', {}, 'withering'),
        el(
          'label',
          { class: 'dev-row' },
          el('span', { class: 'dev-label' }, 'lifespan'),
          el('input', {
            type: 'range',
            min: 0,
            max: 1000,
            step: 1,
            value: toSlider(s.lifespanMin),
            oninput: (e) => {
              const m = fromSlider(Number(e.target.value));
              update({ lifespanMin: m });
              life.textContent = humanTime(m);
            },
          }),
          life,
        ),
        slider('speed up at', 'the petals speed up when this much of them is left', { min: 0, max: 50, step: 1 }, Math.round(s.fastAt * 100), fastAt, (v) => {
          update({ fastAt: v / 100 });
          fastAt.textContent = pctLeft(v / 100);
        }),
        slider('last petals', 'how long the last petals take once they speed up', { min: 200, max: 10000, step: 100 }, s.fastMs, fastMs, (v) => {
          update({ fastMs: v });
          fastMs.textContent = secs(v);
        }),
        slider('stem', 'how long the stem takes to wither once the petals are gone', { min: 200, max: 10000, step: 100 }, s.stemMs, stemMs, (v) => {
          update({ stemMs: v });
          stemMs.textContent = secs(v);
        }),
      ),

      // Section: which drawing tools the studio shows.
      el(
        'section',
        {},
        el('h3', {}, 'drawing tools'),
        el(
          'div',
          { class: 'dev-row' },
          ...['erase', 'undo', 'clear'].map((name) =>
            el(
              'label',
              { class: 'dev-check' },
              el('input', {
                type: 'checkbox',
                checked: s.tools[name],
                onchange: (e) => update({ tools: { ...settings.tools, [name]: e.target.checked } }),
              }),
              name,
            ),
          ),
        ),
      ),

      // Section: whether colour and brush are picked anew for every stroke or once per flower.
      el(
        'section',
        {},
        el('h3', {}, 'random pick'),
        perRow('colorPer', 'colour'),
        perRow('brushPer', 'brush'),
      ),

      // Section: the predefined stems, on or off, and their colour.
      el(
        'section',
        {},
        el('h3', {}, 'stems'),
        el(
          'label',
          { class: 'dev-check' },
          el('input', {
            type: 'checkbox',
            checked: s.stems,
            onchange: (e) => update({ stems: e.target.checked }),
          }),
          'start new drawings with a stem',
        ),
        el(
          'div',
          { class: 'dev-row' },
          el('input', {
            type: 'color',
            value: s.stemColor,
            'aria-label': 'stem colour',
            oninput: (e) => {
              e.target.nextElementSibling.textContent = e.target.value;
              update({ stemColor: e.target.value });
            },
          }),
          el('span', { class: 'dev-hex' }, s.stemColor),
        ),
      ),

      // Section: the colour palette strokes are picked from.
      el(
        'section',
        {},
        el('h3', {}, 'colours'),
        ...colors,
        el(
          'button',
          {
            type: 'button',
            class: 'dev-add',
            onclick: () => {
              update({ colors: [...settings.colors, randomHex()] });
              rerender();
            },
          },
          '+ colour',
        ),
      ),

      // Section: brush texture: a test strip, the fineness, softness, density and speck size;
      // then the brush sizes and how much spray strays.
      el(
        'section',
        {},
        el('h3', {}, 'brush grain'),
        strokes,
        fineness,
        fineNote,
        look('brushSpread', 'softness', 'how wide each stroke\'s dense core is: lower is tight and crisp, higher soft and misty', { min: 0.15, max: 1, step: 0.01 }, fixed(2)),
        look('brushDensity', 'density', 'how many specks land per pixel of the brush: lower lets the paper show through, higher fills it in', { min: 0.2, max: 6, step: 0.05 }, fixed(2)),
        look('brushSpeck', 'speck', 'how big each speck is, in pixels of the drawing (1 is the finest)', { min: 1, max: 4, step: 1 }, (v) => `${v} px`),
        el('h3', {}, 'brush sizes'),
        ...brushes,
        slider('spray', 'how much spray lands around a stroke (share of its specks that stray)', { min: 0, max: 200, step: 1 }, Math.round(s.sprayAmount * 1000), sprayAmount, (v) => {
          update({ sprayAmount: v / 1000 });
          sprayAmount.textContent = `${(v / 10).toFixed(1)}%`;
          redrawPreviews();
        }),
        el(
          'button',
          {
            type: 'button',
            class: 'dev-add',
            onclick: () => {
              update({ brushes: [...settings.brushes, 5], sprayRanges: [...ranges(), 0.5] });
              rerender();
            },
          },
          '+ brush',
        ),
      ),

      // Section: album layout and lettering, and the export button.
      el(
        'section',
        {},
        el('h3', {}, 'album'),
        slider('columns', 'how many columns the album lays its flowers out in', { min: 1, max: 6, step: 1 }, s.albumColumns, albumColumns, (v) => {
          update({ albumColumns: v });
          albumColumns.textContent = String(v);
        }),
        slider('gap', 'empty space above and below the album paper', { min: 0, max: 240, step: 1 }, s.albumGap, albumGap, (v) => {
          update({ albumGap: v });
          albumGap.textContent = `${v} px`;
        }),
        slider('title space', 'room on the paper above the word "album"', { min: 24, max: 240, step: 1 }, s.albumTitleSpace, albumTitleSpace, (v) => {
          update({ albumTitleSpace: v });
          albumTitleSpace.textContent = `${v} px`;
        }),
        el('h3', {}, 'album words'),
        textSpray('thick', 'thickness', 'how much each letter is thickened before it is sprayed', { min: 0, max: 3, step: 0.1 }, (v) => `${v.toFixed(1)} px`),
        textSpray('soft', 'softness', 'how soft the letters\' edges are before the grain breaks them up', { min: 0.2, max: 2.5, step: 0.05 }, fixed(2)),
        textSpray('grain', 'grain', 'how fine the specks are: higher is finer', { min: 0.2, max: 1.6, step: 0.05 }, fixed(2)),
        textSpray('ink', 'ink', 'how much of each letter survives: higher keeps more', { min: 0.5, max: 1.3, step: 0.01 }, fixed(2)),
        el(
          'button',
          {
            type: 'button',
            class: 'dev-add',
            id: 'dev-export-album',
            disabled: !this.exportAlbum,
            onclick: (e) => {
              const btn = e.currentTarget;
              btn.disabled = true;
              this.exportAlbum()
                .catch((err) => console.error('[album export]', err))
                .finally(() => (btn.disabled = false));
            },
          },
          'export album as png',
        ),
      ),

      // Section: the two "clear" buttons. They affect everyone in the shared garden.
      el(
        'section',
        {},
        el('h3', {}, 'clear'),
        el('p', { class: 'dev-note' }, 'for everyone in the shared garden, and it can’t be undone'),
        sure('clear garden', 'every flower in the garden', this.clearGarden),
        sure('clear album', 'every flower in the album', this.clearAlbum),
      ),

      // Footer: back to all the defaults (reloading the page if the fineness changes).
      el(
        'footer',
        {},
        el(
          'button',
          {
            type: 'button',
            class: 'dev-add',
            onclick: () => {
              reset();
              // the default fineness only takes on a fresh page
              if (settings.detail !== DETAIL) location.reload();
              else rerender();
            },
          },
          'reset to defaults',
        ),
      ),
    );
  }
}
