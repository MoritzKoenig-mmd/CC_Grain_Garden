# How Grain Garden works

A guide for people who don't write code. It explains what each part of the project does and how, in plain words. Every code file also has comments inside it that explain it line by line. Start here for the overall picture, then open any file and read its comments.

---

## 1. What the piece is

Grain Garden is one garden on the web that everyone shares. You come in through a gate, press the pencil, and spray a flower. You don't choose the colour or the brush; the garden picks them for you. Plant the flower and it stands in the garden, where it slowly withers grain by grain until it's gone. Anyone can **tend** a flower by opening it and drawing into what's left, which starts its life again. Or they can **pick** it: it leaves the garden and goes into the album, where it stays as it was. At the back of the garden there's a tree with a swing, and a note on the swing that explains the piece.

Everything is shared live. If someone in another city plants, moves or picks a flower, you see it happen, and you see their bee flying about.

---

## 2. How to read the comments in the code

Every file now has two kinds of comment:

- **Plain explanations** (added for this guide). They start with phrases like `WHAT THIS FILE IS:` and use everyday words.
- **The developer's original notes.** They're shorter and more technical.

When the two sit next to each other, a blank line separates them. The plain explanation always comes first.

How a comment looks depends on the language:

| File type | Comment looks like |
|---|---|
| JavaScript (`.js`, `.mjs`) | `// a line starting with two slashes` |
| CSS (`.css`) | `/* text between slash-star and star-slash */` |
| HTML (`.html`) | `<!-- text between these markers -->` |

The computer ignores comments. Adding them didn't change anything the garden does.

---

## 3. A small dictionary

| Word | What it means here |
|---|---|
| **HTML** | The page's skeleton: a list of everything on the page (`index.html`). |
| **CSS** | How things look: sizes, colours, positions, animations (`style.css`). |
| **JavaScript** | How things behave: everything in the `js/` folder. |
| **Canvas** | A blank rectangle on the page that code paints on pixel by pixel. The garden, the drawing sheet, the gate and the tree are all canvases. |
| **Pixel** | One tiny square of a picture. |
| **Palette drawing / grid** | How a flower is stored: a square grid of numbers, one per pixel. 0 means empty, 1 means "the flower's 1st colour", 2 means "its 2nd colour", and so on. |
| **Function** | A small machine in the code. You give it inputs and it does something or gives back a result. Written `name(...)`. |
| **Class** | A blueprint. `Flower` describes what every flower knows and can do; `new Flower(...)` makes one actual flower. |
| **`const` / `let`** | A named value. `const` never changes; `let` can. |
| **Event / listener** | Something that happens (a click, a key press, a finger moving), plus the code that runs when it does. |
| **Callback** | A function handed to another part so it can "call back" when something happens. It works like leaving your phone number. |
| **Frame** | One redraw of the screen. The garden redraws itself about 60 times a second, like the frames of a film. |
| **Seed** | A starting number for randomness. The same seed always gives the same "random" result, which is how every visitor sees the same flower wither in the same way. |
| **localStorage** | A small notebook every website gets inside your browser. It's still there after you close the tab. |
| **The room** | The shared online data on playhtml's servers that every visitor's garden follows. |
| **Record** | A flower written out as plain text data, so it can be saved or sent to the room. |
| **Promise / async / await** | The code's way of saying "this takes time, so wait for the answer without freezing the page". |
| **Import / export** | How one code file borrows pieces from another. |

---

## 4. Map of the files

### The page

| File | In one sentence |
|---|---|
| `index.html` | The skeleton: every element on the page, plus the note's text and the "spray paint" filter for words. |
| `style.css` | How everything looks: buttons, the studio, the album, cursors, animations. |

### The code (`js/`)

**Starting and connecting**

| File | In one sentence |
|---|---|
| `main.js` | The conductor. It builds every part, wires them together and keeps the garden in step with the shared room. |
| `shared.js` | The bridge to the internet. It connects to playhtml's shared room. |
| `store.js` | Packs flowers into compact text (and unpacks them) for saving and sending. |
| `settings.js` | Every adjustable value (speeds, colours, brush sizes...), remembered per browser. |
| `config.js` | Fixed numbers everyone shares: grid size, zoom, garden proportions, colour helpers. |

**The garden and its flowers**

| File | In one sentence |
|---|---|
| `garden.js` | The big canvas: layout, mouse/finger input, scrolling, and the 60-frames-a-second drawing loop. |
| `flower.js` | One flower: what it remembers and, above all, **how it withers**. |
| `noise.js` | Controlled randomness: seeded random numbers and the blotchy "noise" patterns that decay follows. |
| `stems.js` | The ready-made stems a new drawing starts with, and the stem that grows down into the ground once a flower is planted. |
| `seed.js` | Draws the six starter flowers a brand-new garden begins with. |

**Drawing and keeping**

| File | In one sentence |
|---|---|
| `brush.js` | The spray can. Every mark in the piece is made with it. |
| `studio.js` | The drawing sheet: spraying, random colours and brushes, planting, keeping. |
| `album.js` | The album of picked flowers, shared by everyone, and the PNG export. |
| `deco.js` | Paints the album's paper and its hand-drawn yellow line to fit any length. |

**Places and movement**

| File | In one sentence |
|---|---|
| `scene.js` | Shared machinery for the gate and the tree: growing in and withering away over the garden. |
| `intro.js` | The gate, the way in. |
| `tree.js` | The tree with the swing and the note. |
| `places.js` | The small gate and small tree at the back of the garden, which lead to those places. |
| `picture.js` | Turns image files into palette drawings so they can wither like flowers, and makes the fence endless. |

**Bees, hints and tools**

| File | In one sentence |
|---|---|
| `bee.js` | Your bee, which follows the mouse (or wanders by itself on a phone). |
| `bees.js` | Everyone else's bees, plus flowers being carried by other people. |
| `hint.js` | The one-time "scroll / swipe" sign on narrow screens. |
| `dev.js` | The hidden settings panel for the makers (`?dev` in the address, or Shift+D). |

### Other folders

| Folder or file | In one sentence |
|---|---|
| `tools/make-assets.mjs` | **Not part of the website.** A tool run on the makers' computer to generate the tree, swing, note, vine and the small gate/tree pictures with the same spray brush. |
| `img/` | The finished pictures the site uses: icons, cursors, the bee, the paper frame, the gate, the tree... |
| `_assets/` | Source material: original exports and screenshots. The site doesn't load these. |

---

## 5. The journey of one visit

1. **The page loads.** The browser reads `index.html`, then `style.css`, then `js/main.js`.
2. **main.js builds everything**: the garden, the studio, the album, the bee, the gate, the tree and the dev panel. At the same moment it starts connecting to the shared room (`shared.js`). If the room answers in time (each step gets 10 seconds), the garden is **shared**. If not, the garden goes **alone** and is saved only in this browser.
3. **The gate.** The gate covers the screen (`intro.js`). Hovering the gap makes a little arrow sprout. Pressing it makes the gate **wither away** like a flower (`scene.js`), and the garden shows through underneath. The web address changes to `#garden`.
4. **The garden** (`garden.js`) redraws about 60 times a second: background, the small gate and tree at the back, then every flower from back to front, each swaying gently. Your bee follows your mouse (`bee.js`). Other visitors' bees fly around too (`bees.js`).
5. **Drawing.** The pencil opens the studio (`studio.js`). A short stem is already there (`stems.js`). Each stroke sprays specks with the spray brush (`brush.js`) in a colour the garden picks at random (`settings.js`).
6. **Planting.** The shovel hands the drawing to `main.js`. The garden finds the emptiest spot on screen and plants it there. `main.js` sends it to the room, the room tells every other open garden, and the flower appears for everyone.
7. **Withering.** From the moment it's planted, the flower's clock runs (`flower.js`). Over 10 minutes (by default) its pixels disappear in blotchy patches, with a dry, crumbly edge. Then the last petals go quickly, then the stem. When nothing is left, the flower is removed for everyone.
8. **Tending.** Pressing a flower pauses its clock and opens the studio with what's left of it. Drawing into it and planting again gives it a fresh life and a new pattern of decay.
9. **Picking.** In the studio, the book button keeps the flower. The sheet flies into the album icon, the flower leaves the garden, and it appears in everyone's album (`album.js`), where it never withers.
10. **The tree.** Pressing the small tree at the back goes to the tree (`tree.js`). It grows in over the garden. The note on the swing opens into the letter that explains the piece. The curly vine leads back.

---

## 6. The big ideas, explained

### 6.1 Why everything looks grainy

A flower isn't stored as a picture. It's stored as a **grid of colour numbers**: 288 × 288 tiles at the default "fineness". On screen, each tile is blown up into a bigger square **with hard edges**; smoothing is switched off on purpose. That blockiness is the grain. The same trick is used for the gate, the tree and the album's paper.

Storing colour *numbers* instead of colours has another advantage: each flower carries its own small list of colours, and "number 3" simply means "the third colour on my list".

### 6.2 The spray can (`brush.js`)

The brush never draws a solid line. Each "puff" throws dozens of single specks around the pointer. Their distance from the centre follows a **bell curve**, so most land close to the centre and fewer land further out, like real spray paint. A small share are "strays" that fly further, making the speckled fringe. A stroke is lots of puffs placed close together along the path of your finger.

### 6.3 Withering (`flower.js` + `noise.js`)

This is the core of the piece, so here it is step by step:

1. When a flower is made, every pixel gets a **secret number between 0 and 1**, its *wither value*. The numbers come from the flower's **seed** (so everyone's screen computes the same ones). They come from **layered noise**: big blotches, medium blotches, small blotches and a bit of pure grain. Neighbouring pixels have similar numbers, which is why decay spreads in organic patches instead of random dots.
2. The numbers are then **re-spaced evenly** (ranked): exactly 30% of pixels are below 0.3, half are below 0.5, and so on. That makes the withering move at a steady pace.
3. As time passes, a **wither level** rises from 0 to 1. Every pixel whose secret number is below the level is gone.
4. Just above the level is a thin **drying edge**: some grains there turn dusty brown or pale ash before they disappear. The rest of the flower slowly fades toward dust.
5. The level depends only on **how long ago the flower was last tended**. That's why it continues exactly where it was after a reload, and why it looks the same for everyone.
6. **Three phases**: the petals wither slowly for most of the lifespan, the last 10% vanishes within a few seconds, then the stem goes. Stem pixels are recognised **by their colour** (the stem green), which is why the garden never gives a stroke that colour.

### 6.4 One garden for everyone (`shared.js`, `main.js`, `bees.js`)

The site is just files on GitHub Pages, which can't store anything. So the shared data lives with **playhtml**, a free online service. Think of it as a whiteboard in the cloud that every open garden watches.

- **The room is the truth.** Planting, moving, tending and picking all write to the room. When the room changes, by your doing or anyone else's, every garden updates itself to match.
- Flowers travel as compact **records**: position, colours, seed, clock and the drawing, compressed with *run-length encoding* ("value 0, 500 times" instead of 500 zeros).
- The **withering speed** is stored in the room too, so a flower withers on the same clock for everyone.
- **Bees** use playhtml's *presence*: short-lived "I'm here, at this spot" messages, sent about 12 times a second and never stored. When someone leaves, their bee disappears. A flower someone is dragging travels in the same message, so you see it carried across your garden.
- **If the room can't be reached**, the garden quietly works alone, saved in this browser's localStorage.

### 6.5 Places that grow and wither (`scene.js`, `intro.js`, `tree.js`, `places.js`)

The gate and the tree are full-screen layers over the garden. Their pictures are image files turned into palette drawings (`picture.js`), so they can wither with the **same code as the flowers**. Leaving a place, its pictures dissolve and its white paper lifts off grain by grain, uncovering the garden. Arriving, the same happens in reverse. Each place has its own web address (`#garden`, `#tree`), so the browser's back button walks between them.

### 6.6 The animation loop

Anything that moves (the garden, each scene, the bee, other bees) runs a loop. The code asks the browser to "call me before the next screen refresh" (`requestAnimationFrame`), redraws, then asks again. Movement that follows a target (the bee chasing the mouse, other bees, carried flowers) uses `smoothDamp`: picture a spring with a damper, so things glide smoothly without overshooting.

### 6.7 Settings and dev mode (`settings.js`, `dev.js`)

Almost every number that shapes the experience can be changed live in the hidden **dev panel**: colours, brush sizes and texture, withering speed, the bee's behaviour, album layout. Changes are saved in the browser and applied immediately. Visitors never see the panel.

### 6.8 Pictures made by code (`tools/make-assets.mjs`)

The tree, swing, note and vine aren't hand-made image files. A tool draws them with the flowers' spray brush and a simulated "hand" that makes lines bow and tremble, then saves them as PNGs. Changing the number given to the tool gives a different, equally hand-drawn-looking variation.

---

## 7. Who talks to whom

```
index.html ──loads──▶ main.js   (the conductor: builds and connects everything below)
   │
   ├─ garden.js ───── flower.js ── noise.js, stems.js ── brush.js
   ├─ studio.js ───── brush.js, stems.js, noise.js
   ├─ album.js ────── deco.js ── brush.js;  store.js
   ├─ intro.js, tree.js ── scene.js, picture.js
   ├─ places.js ───── picture.js      (handed to garden.js, which draws them at the back)
   ├─ bee.js, bees.js, hint.js, dev.js
   ├─ seed.js ─────── brush.js
   ├─ shared.js       (the online room; bees.js talks through it too)
   └─ store.js        (packing flowers into text)

settings.js and config.js are used by almost every file.
```

---

## 8. Where to change common things

| I want to... | Look in |
|---|---|
| Edit the note on the swing | `index.html`, the `<article class="reader-sheet">` block |
| Change how long flowers live by default | `js/settings.js`, `lifespanMin` in `DEFAULTS` (also adjustable live in dev mode) |
| Change the colour palette | `js/settings.js`, `colors` in `DEFAULTS` (or dev mode) |
| Change brush sizes or texture | `js/settings.js` `DEFAULTS` (or dev mode, "brush grain") |
| Change the garden's proportions | `js/config.js`, `WORLD_ASPECT` |
| Change the starter flowers | `js/seed.js`, `seedFlowers()` |
| Change the predefined stems | `js/stems.js`, `STEMS` |
| Change button sizes, fonts or colours | `style.css` |
| Regenerate the tree and its friends | run `node tools/make-assets.mjs` (keep the numbers in `js/tree.js` and `js/places.js` matching) |

**One warning about the shared garden:** if you ever change the *shape* of what's stored in the room, give the channel a new name (for example `flowers-v1` → `flowers-v2` in `js/shared.js`). Old rooms keep their old data, and the new code shouldn't misread it.
