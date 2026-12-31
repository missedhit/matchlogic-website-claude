// Behaviour for the design improvements (see src/styles/enhance.css).
// Loaded only when enhancements are on.

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ------------------------------------------------------------------ */
/* Testimonial deck                                                    */
/* ------------------------------------------------------------------ */

function initTestimonials() {
  document.querySelectorAll('[data-tm]').forEach((root) => {
    const deck = root.querySelector('[data-tm-deck]');
    const slides = Array.from(root.querySelectorAll('[data-tm-slide]'));
    const count = slides.length;
    if (!deck || count < 2) return;

    const bars = Array.from(root.querySelectorAll('[data-tm-bar]'));
    const current = root.querySelector('[data-tm-current]');
    const status = root.querySelector('[data-tm-status]');
    let index = 0;

    const render = () => {
      slides.forEach((slide, i) => {
        const pos = (i - index + count) % count;
        slide.dataset.pos = pos > 2 ? 'x' : String(pos);
        slide.inert = pos !== 0;
        slide.setAttribute('aria-hidden', String(pos !== 0));
      });
      bars.forEach((bar, i) => {
        if (i === index) bar.setAttribute('aria-current', 'true');
        else bar.removeAttribute('aria-current');
      });
      if (current) current.textContent = String(index + 1).padStart(2, '0');
    };

    const back = () => {
      const depth = Math.min(count - 1, 2);
      const narrow = window.matchMedia('(max-width: 767px)').matches;
      const step = narrow ? 12 : 15;
      return `translateY(${depth * step}px) scale(${depth === 1 ? (narrow ? 0.95 : 0.955) : narrow ? 0.9 : 0.91})`;
    };

    const show = (next, direction) => {
      next = (next + count) % count;
      if (next === index) return;
      const leaving = slides[index];
      index = next;
      render();
      if (status) status.textContent = `Quote ${index + 1} of ${count}`;
      if (reducedMotion.matches || !leaving.animate) return;

      const away = 'translateX(-44px) rotate(-1.6deg)';
      if (direction > 0) {
        // the top card slides off, then settles at the back of the deck
        leaving.animate(
          [
            { transform: 'none', opacity: 1, zIndex: 4 },
            { transform: away, opacity: 0, zIndex: 4, offset: 0.42 },
            { transform: back(), opacity: 0, zIndex: 0, offset: 0.43 },
            { transform: back(), opacity: 1, zIndex: 0 },
          ],
          { duration: 620, easing: 'ease-out' },
        );
      } else {
        // the card from the back comes in over the top
        slides[index].animate(
          [
            { transform: away, opacity: 0, zIndex: 4 },
            { transform: 'none', opacity: 1, zIndex: 4 },
          ],
          { duration: 420, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)' },
        );
      }
    };

    root.querySelector('[data-tm-next]')?.addEventListener('click', () => show(index + 1, 1));
    root.querySelector('[data-tm-prev]')?.addEventListener('click', () => show(index - 1, -1));
    bars.forEach((bar, i) => bar.addEventListener('click', () => show(i, i > index ? 1 : -1)));

    root.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') show(index + 1, 1);
      else if (event.key === 'ArrowLeft') show(index - 1, -1);
    });

    // swipe
    let startX = null;
    let startY = 0;
    deck.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      startX = event.clientX;
      startY = event.clientY;
    });
    const end = (event) => {
      if (startX === null) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      startX = null;
      if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      if (dx < 0) show(index + 1, 1);
      else show(index - 1, -1);
    };
    deck.addEventListener('pointerup', end);
    deck.addEventListener('pointercancel', () => {
      startX = null;
    });

    render();
    deck.setAttribute('data-ready', '');
  });
}

/* ------------------------------------------------------------------ */
/* Hero illustration: layers follow the pointer and the scroll          */
/* ------------------------------------------------------------------ */

function initHeroVisual() {
  const hero = document.querySelector("[data-hv]");
  if (!hero || reducedMotion.matches) return;
  const area = hero.closest("section") || hero;

  let visible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
    }).observe(area);
  }

  let frame = 0;
  let x = 0;
  let y = 0;
  const paint = () => {
    frame = 0;
    const rect = area.getBoundingClientRect();
    const scrolled = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
    hero.style.setProperty("--hv-x", x.toFixed(3));
    hero.style.setProperty("--hv-y", y.toFixed(3));
    hero.style.setProperty("--hv-s", scrolled.toFixed(3));
  };
  const request = () => {
    if (visible && !frame) frame = requestAnimationFrame(paint);
  };

  window.addEventListener("scroll", request, { passive: true });

  // only where there is a real pointer; on touch screens the layers follow the scroll alone
  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    area.addEventListener("pointermove", (event) => {
      const rect = area.getBoundingClientRect();
      x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      request();
    });
    area.addEventListener("pointerleave", () => {
      x = 0;
      y = 0;
      request();
    });
  }
  paint();
}

/* ------------------------------------------------------------------ */
/* Forms: an address is needed before a lead can be sent                */
/* ------------------------------------------------------------------ */

// On Webflow no field was required, so an empty form could be submitted, although the
// labels say "First Name *". Every field whose label carries an asterisk, and every
// email field, is now required.
function initRequiredFields() {
  document.querySelectorAll('form[action="/api/forms"]').forEach((form) => {
    form.querySelectorAll('input[type="email"]').forEach((input) => {
      input.required = true;
    });
    form.querySelectorAll('.ft-label').forEach((label) => {
      const field = label.parentElement?.querySelector('input, select, textarea');
      if (field && label.textContent.trim().endsWith('*')) field.required = true;
    });
  });
}

function start() {
  initTestimonials();
  initHeroVisual();
  initRequiredFields();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
