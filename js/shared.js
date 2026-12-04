// WHAT THIS FILE IS: shared.js is the bridge to the internet. It connects to playhtml, a free
// online service made for exactly this: small websites whose visitors share live data. Picture
// the "room" as a shared whiteboard in the cloud: anyone connected can write on it, and everyone
// else sees the change within a moment. The site itself is only files on GitHub Pages, which
// can't store anything, so the shared garden lives on playhtml's servers instead. (Yjs and
// PartyKit, mentioned below, are what playhtml is built on: Yjs merges many people's changes
// without conflicts, PartyKit runs the servers.)

// One garden for everyone. The flowers live in a playhtml room (playhtml.fun,
// a hosted Yjs/PartyKit service, so the site stays plain files on GitHub
// Pages): planting, tending, moving and picking a flower change the room, and
// every open garden follows it. The withering settings live there too, so a
// flower withers on the same clock for everyone and one person's dev lifespan
// can't wither everybody else's garden.
//
// playhtml prefixes rooms with the page's host name, so the live site, a
// localhost copy and a 127.0.0.1 copy are three separate gardens.

// LIB: the web address the playhtml code is downloaded from, pinned to version 2.16.0 so an
// update can't break the garden by surprise. ROOM: the shared room's name. WAIT_MS: give up after
// 10 seconds.
const LIB = 'https://unpkg.com/playhtml@2.16.0';
const ROOM = 'grain-garden';
const WAIT_MS = 10000; // give up and garden alone after this long

// within(promise, ms): a "promise" is JavaScript's way of saying "an answer will come later".
// Promise.race waits for whichever comes first: the real answer, or a timer that fails after ms
// milliseconds. So any slow step becomes "answer within 10 seconds, or fail".
const within = (promise, ms) =>
  Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error('timed out')), ms))]);

// keyed(channel): playhtml stores data in named "channels". This wraps a channel that holds many
// records labelled by id (like a filing cabinet with one drawer per flower) in a few easy
// commands: get (read them all), onChange (be told about changes), put and putMany (add or
// replace), patch (change a few details), remove (take one out) and clear (empty it). Each
// command hands setData a small function that edits the shared data in place: that's what lets
// playhtml merge two people's edits made at the same moment, instead of one wiping out the other.

// A keyed map of records in one page-data channel. Writes are mutations, so
// two people changing different flowers at once both land.
function keyed(channel) {
  return {
    get: () => channel.getData() || {},
    onChange: (fn) => channel.onUpdate((data) => fn(data || {})),
    put(record) {
      channel.setData((all) => {
        all[record.id] = record;
      });
    },
    putMany(records) {
      if (!records.length) return;
      channel.setData((all) => {
        for (const r of records) all[r.id] = r;
      });
    },
    // change some fields of records that are still there: { id: { field: value } }
    patch(changes) {
      channel.setData((all) => {
        for (const [id, fields] of Object.entries(changes)) if (all[id]) Object.assign(all[id], fields);
      });
    },
    remove(id) {
      channel.setData((all) => {
        if (all[id]) delete all[id];
      });
    },
    // every record gone, in one change
    clear() {
      channel.setData((all) => {
        for (const id of Object.keys(all)) delete all[id];
      });
    },
  };
}

// values(channel): a simpler wrapper for a channel holding a handful of named values (like the
// withering settings), with get, onChange and set.

// A flat object of values in one page-data channel.
function values(channel) {
  return {
    get: () => channel.getData() || {},
    onChange: (fn) => channel.onUpdate((data) => fn(data || {})),
    set(patch) {
      channel.setData((v) => {
        Object.assign(v, patch);
      });
    },
  };
}

// visitor() gives this tab an identity: a random unique code (publicKey) and three colours. It is
// kept in sessionStorage, which, unlike localStorage, belongs to a single tab and is forgotten
// when that tab closes. crypto.randomUUID makes a long random code; older browsers get one made
// from the time and a random number instead.

// Every tab is a visitor of its own, with its own bee. (playhtml keeps one
// identity per browser and hides a browser's tabs from each other, so two tabs
// side by side wouldn't see each other's bees or the flowers they carry.) Kept
// in sessionStorage: a reload is the same visitor, a new tab a new one.
const VISITOR_KEY = 'grain-garden/visitor';
const PALETTE = ['#ff1744', '#ff1fb4', '#ff6a00', '#ffd000', '#00e65c', '#00b4ff', '#2d5bff', '#7c3aff'];

function visitor() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(VISITOR_KEY) || 'null');
    if (saved && typeof saved.publicKey === 'string') return saved;
  } catch {}
  const k = Math.floor(Math.random() * PALETTE.length);
  const me = {
    publicKey: crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    playerStyle: { colorPalette: [0, 3, 5].map((d) => PALETTE[(k + d) % PALETTE.length]) },
    createdAt: Date.now(),
  };
  try {
    sessionStorage.setItem(VISITOR_KEY, JSON.stringify(me));
  } catch {}
  return me;
}

// connect(): first download playhtml (import(LIB)), then start it in our room with our visitor
// identity and wait until it's ready; each step must finish within 10 seconds. Then hand back
// everything the rest of the code uses:
// - flowers: every flower in the garden, by id;
// - withering: the shared withering settings;
// - meta: notes about the room (has it been sown with starter flowers yet?);
// - album: every kept flower;
// - people: who is here right now (used for the bees).
// The "-v1" endings are format versions: if the shape of the data ever changes, a new name (like
// flowers-v2) starts afresh instead of misreading old data.

// Connect to the room. Rejects if playhtml can't be loaded or reached in time.
export async function connect() {
  const { playhtml } = await within(import(LIB), WAIT_MS);
  await within(
    Promise.resolve(playhtml.init({ room: ROOM, playerIdentity: visitor() })).then(() => playhtml.ready),
    WAIT_MS,
  );
  return {
    flowers: keyed(playhtml.createPageData('flowers-v1', {})),
    withering: values(playhtml.createPageData('withering-v1', {})),
    meta: values(playhtml.createPageData('garden-v1', { seeded: false })),
    album: keyed(playhtml.createPageData('album-v1', {})), // everyone's kept flowers (js/album.js)
    people: playhtml.people, // who's here right now, and their bees (js/bees.js)
  };
}
