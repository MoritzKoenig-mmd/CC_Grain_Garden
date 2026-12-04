// WHAT THIS FILE IS: hint.js shows the "scroll" sign (or "swipe" on touch screens) with its
// arrow, once, when you first enter the garden, if the garden is wider than your screen. It goes
// away as soon as you scroll a little, or after 7 seconds.

// "there's more this way": on a screen narrower than the garden, once the
// garden is first entered, the leafy arrow from the gate (img/arrow.png),
// turned to point right, nudges that way next to a sprayed word. It goes as
// soon as the garden's scrolled, or after a while, and only comes once.

const STAY_MS = 7000; // how long it stays if nobody scrolls
const FADE_MS = 600; // matches .scroll-hint's transition in style.css
const ENOUGH = 30; // scrolled this far (px), it's been understood

export class ScrollHint {
  // "state" only ever moves forward: "waiting" (not shown yet), "shown", then "done", so the hint
  // never comes back. The word is "swipe" on devices that can't hover (touch screens), otherwise
  // "scroll".
  constructor(el, garden) {
    this.el = el;
    this.garden = garden;
    this.state = 'waiting'; // waiting → shown → done
    el.querySelector('.hint-word').textContent = matchMedia('(hover: none)').matches ? 'swipe' : 'scroll';
  }

  // show(delay): after delay milliseconds (setTimeout runs code later), check it's still needed:
  // not shown before, the garden active, wider than the screen and not scrolled yet. Then show
  // it, and set a timer to hide it after 7 seconds.

  // Show it after `delay` ms (the gate withers away first), if there's
  // anywhere to scroll to and nothing's open over the garden by then.
  show(delay = 0) {
    if (this.state !== 'waiting') return;
    clearTimeout(this.pending);
    this.pending = setTimeout(() => {
      const g = this.garden;
      if (this.state !== 'waiting' || !g.active || g.w <= g.vw || g.view > ENOUGH) return;
      this.state = 'shown';
      this.el.hidden = false;
      // Waiting two screen refreshes before adding "on" lets the browser first draw it invisible,
      // so the fade in (set in style.css) really plays.
      requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.add('on')));
      this.timer = setTimeout(() => this.hide(), STAY_MS);
    }, delay);
  }

  // scrolled(): called whenever the garden scrolls; once it's 30 pixels from the start, the hint
  // has done its job.

  // the garden scrolled
  scrolled() {
    if (this.state === 'shown' && this.garden.view > ENOUGH) this.hide();
  }

  // hide(): mark it done, cancel any waiting timers, fade it out, and hide it completely once the
  // fade is over (600 milliseconds).
  hide() {
    if (this.state === 'done') return;
    const was = this.state;
    this.state = 'done';
    clearTimeout(this.pending);
    clearTimeout(this.timer);
    if (was !== 'shown') return;
    this.el.classList.remove('on');
    setTimeout(() => (this.el.hidden = true), FADE_MS);
  }
}
