// "there's more this way": on a screen narrower than the garden, once the
// garden is first entered, the leafy arrow from the gate (img/arrow.png),
// turned to point right, nudges that way next to a sprayed word. It goes as
// soon as the garden's scrolled, or after a while, and only comes once.

const STAY_MS = 7000; // how long it stays if nobody scrolls
const FADE_MS = 600; // matches .scroll-hint's transition in style.css
const ENOUGH = 30; // scrolled this far (px), it's been understood

export class ScrollHint {
  constructor(el, garden) {
    this.el = el;
    this.garden = garden;
    this.state = 'waiting'; // waiting → shown → done
    el.querySelector('.hint-word').textContent = matchMedia('(hover: none)').matches ? 'swipe' : 'scroll';
  }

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
      requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.add('on')));
      this.timer = setTimeout(() => this.hide(), STAY_MS);
    }, delay);
  }

  // the garden scrolled
  scrolled() {
    if (this.state === 'shown' && this.garden.view > ENOUGH) this.hide();
  }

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
