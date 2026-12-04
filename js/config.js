// WHAT THIS FILE IS: config.js holds fixed numbers and small helpers that the rest of the code
// shares: how many pixels a flower drawing has, how big things appear on screen, the garden's
// proportions, a few colours, and converters between ways of writing colours.
//
// READING THE CODE: "export" in front of a name means other files may import (borrow) it. "const"
// introduces a value that is set once and never changes. "function name(...) { ... }" is a small
// machine: give it inputs in the brackets and it returns a result. "(a, b) => ..." is a shorter
// way of writing a function. Lines starting with // are comments like this one; the computer
// ignores them.

// Fixed constants. Everything people can tweak lives in settings.js (dev mode).

// HOW A FLOWER IS STORED: a flower drawing is a small square grid of pixels, like a mosaic of
// tiles. Each tile holds a number: 0 means empty paper, 1 means "the flower's first colour", 2
// "its second colour", and so on. On screen each tile is blown up into a bigger square with hard
// edges (no smoothing), and that blockiness IS the grainy spray look of the whole piece.

// Resolution of a flower drawing (art pixels per side). Drawings are stored
// at this size and scaled up with hard edges, which gives the grain.
//
// BASE is the grid everything was first laid out on: brush radii, stem shapes,
// the seed flowers and the drawing's size on screen are all given in BASE px.
// DETAIL (the "fineness" in dev mode) splits each of those into DETAIL×DETAIL
// finer art px, so the same strokes come out with a finer grain. Each flower
// records the grid it was drawn on (js/store.js), so flowers drawn at another
// fineness are resampled to this one.
// BASE = 144: the original grid, 144 by 144 tiles. Many measurements throughout the code (brush
// sizes, stem shapes, positions) are given in these "BASE pixels".
export const BASE = 144;
// DETAIL is the "fineness": how many smaller tiles each BASE tile is split into along each side.
// The default of 2 makes the real drawing grid 288 by 288, so the grain is twice as fine. DETAILS
// lists the choices offered in dev mode.
export const DEFAULT_DETAIL = 2;
export const DETAILS = [1, 1.5, 2, 2.5, 3];
// readDetail() looks in the browser's storage for a fineness chosen in dev mode. That storage,
// "localStorage", is a small notebook every website gets inside your browser; it survives closing
// the tab. "try { ... } catch { ... }" means: attempt this, and if anything goes wrong (nothing
// saved, or the saved text is garbled), quietly use the default instead of crashing.
function readDetail() {
  try {
    const saved = JSON.parse(localStorage.getItem('grain-garden/settings') || 'null');
    // a fineness picked while it was being tried out (before settings version 16) gives way to the default
    const d = (saved?.version || 0) >= 16 ? saved.detail : undefined;
    return DETAILS.includes(d) ? d : DEFAULT_DETAIL;
  } catch {
    return DEFAULT_DETAIL;
  }
}
// ART is the real size of every drawing grid on this page: 144 times the fineness, rounded to a
// whole number (288 by default). It is worked out once, when the page loads; that's why changing
// the fineness in dev mode reloads the page.
export const ART = Math.round(BASE * readDetail());
// art px per BASE px (exact, from the rounded grid)
export const DETAIL = ART / BASE;

// artScale(w, h) answers "how many screen pixels wide should one BASE pixel be?" for a garden w
// wide and h tall. 1.9 is the basic zoom. Math.min and Math.max clamp the result, so things don't
// become tiny on a phone or huge on a big monitor: between half and 1.3 times the basic zoom,
// depending on how the screen compares to 900 by 850.

// Screen px per BASE px (divide by DETAIL for one art px of a drawing).
// Everything sprayed (flowers, the gate, the tree) is laid out at this one
// size; it only follows the size of the screen. The flowers' grain is DETAIL
// times finer than the gate's and the tree's.
export const artScale = (w, h) => 1.9 * Math.min(1.3, Math.max(0.5, Math.min(h / 850, w / 900)));

// WORLD_ASPECT: the garden is always 1168/843 (about 1.39) times as wide as it is tall, like a
// landscape painting. A phone held upright is much narrower than that, so it shows part of the
// garden and you swipe sideways to see the rest.

// The garden's shape, width over height, the same on every screen so that it
// looks the same everywhere: it is always as tall as the screen and this many
// times as wide. A screen narrower than that (a phone) shows a slice of it and
// scrolls sideways; a wider one gets a wider garden rather than empty sides.
// (1168 × 843: the desktop garden in the Figma file.)
export const WORLD_ASPECT = 1168 / 843;

// DRY_BAND: as a flower withers, its pixels disappear one after another. Just before a pixel
// disappears it "dries" (turns dusty brown or pale ash). This number sets how wide that dry zone
// in front of the disappearing edge is.

// Width of the "drying" edge in front of the erosion (0..1 of the noise range).
export const DRY_BAND = 0.08;


// These colours are written as [red, green, blue], each from 0 to 255. DUST is a brownish grey
// that withering colours fade toward; ASH is a pale beige used for some of the dry grains.
export const DUST = [146, 124, 100];
export const ASH = [228, 218, 200];

// LEGACY_PALETTE: the colour list of an earlier version. The numbers in a flower's grid point
// into a list of colours; flowers saved before each flower carried its own list fall back to this
// one. The colours are written as "hex" codes: # then two characters each for red, green and
// blue, counted in base 16 (00 is none, ff is full). #e8141c is a strong red.

// Flowers saved before each flower kept its own colours used this palette.
export const LEGACY_PALETTE = [
  '#e8141c', '#a9adf5', '#161418', '#f5a524', '#f6dc3c', '#f48cc0', '#3fae55', '#8fd3f0',
];

// NEON is a lookup table, "old colour: new colour". toNeon(colors) goes through a list of colours
// and swaps every old soft colour for its neon version; colours not in the table stay as they are
// (that's what "?? c" means: "or else, c").

// The colours went neon. Flowers, album pages and settings saved with the old
// softer colours are shown in the neon version of each.
const NEON = {
  '#e8141c': '#ff1744', // red
  '#a9adf5': '#7c3aff', // lavender → violet
  '#f5a524': '#ff6a00', // orange
  '#f6dc3c': '#ffd000', // yellow
  '#f48cc0': '#ff1fb4', // pink
  '#3fae55': '#00e65c', // green
  '#8fd3f0': '#00b4ff', // light blue → sky
};
export const toNeon = (colors) => colors.map((c) => NEON[c.toLowerCase()] ?? c);

// hexToRgb turns "#ff1744" into [255, 23, 68]. It reads the six hex characters as one big number,
// then picks out the red, green and blue parts with "bit shifting" (>> slides the digits along, &
// 255 keeps only the last part), a standard trick for unpacking colour codes.
export const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

// toRgbTable builds the lookup list used for painting: position 0 is empty (null, because pixel
// value 0 means "no paint"), position 1 holds the first colour as [r, g, b], and so on. Painting
// a pixel is then simply "look its number up in this table".

// [null, rgb, rgb, ...] so that pixel value v maps to colours[v - 1].
export const toRgbTable = (colors) => [null, ...colors.map(hexToRgb)];
