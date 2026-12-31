// Site interactions. A small hand-written replacement for webflow.js + jQuery.
// Markup keeps the original class names (w-nav, w-dropdown, w-tabs, w-slider ...)
// so the ported stylesheet applies unchanged.

const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let uid = 0;

/* ---------------------------------------------------------------- dropdowns */

const dropdowns = [];

function initDropdowns() {
  $$('.w-dropdown').forEach((root, index) => {
    const toggle = root.querySelector('.w-dropdown-toggle');
    const list = root.querySelector('.w-dropdown-list');
    if (!toggle || !list) return;

    toggle.id ||= `w-dropdown-toggle-${index}`;
    list.id ||= `w-dropdown-list-${index}`;
    toggle.setAttribute('aria-controls', list.id);
    toggle.setAttribute('aria-haspopup', 'menu');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('role', 'button');
    toggle.tabIndex = 0;
    list.setAttribute('aria-labelledby', toggle.id);
    $$('.w-icon-dropdown-toggle', toggle).forEach((icon) => icon.setAttribute('aria-hidden', 'true'));

    const dropdown = {
      root,
      toggle,
      isOpen: () => toggle.classList.contains('w--open'),
      set(open) {
        toggle.classList.toggle('w--open', open);
        list.classList.toggle('w--open', open);
        toggle.setAttribute('aria-expanded', String(open));
        root.style.zIndex = open ? '901' : '';
      },
    };
    dropdowns.push(dropdown);

    const onToggle = () => {
      const open = !dropdown.isOpen();
      dropdowns.forEach((other) => other !== dropdown && other.set(false));
      dropdown.set(open);
    };
    toggle.addEventListener('click', onToggle);
    toggle.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onToggle();
      } else if (event.key === 'ArrowDown' && dropdown.isOpen()) {
        event.preventDefault();
        list.querySelector('a[href]')?.focus();
      }
    });

    if (root.dataset.hover === 'true') {
      const delay = Number(root.dataset.delay) || 0;
      let timer;
      root.addEventListener('mouseenter', () => {
        clearTimeout(timer);
        dropdown.set(true);
      });
      root.addEventListener('mouseleave', () => {
        timer = setTimeout(() => dropdown.set(false), delay);
      });
    }
  });

  document.addEventListener('click', (event) => {
    dropdowns.forEach((dropdown) => {
      if (!dropdown.root.contains(event.target)) dropdown.set(false);
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    dropdowns.forEach((dropdown) => {
      if (!dropdown.isOpen()) return;
      dropdown.set(false);
      if (dropdown.root.contains(document.activeElement)) dropdown.toggle.focus();
    });
  });
}

/* --------------------------------------------------------------- navigation */

const COLLAPSE_AT = { all: Infinity, medium: 991, small: 767, tiny: 479 };

function initNav() {
  $$('.w-nav').forEach((nav, index) => {
    const button = nav.querySelector('.w-nav-button');
    const menu = nav.querySelector('.w-nav-menu');
    if (!button || !menu) return;

    const collapseAt = COLLAPSE_AT[nav.dataset.collapse] ?? 0;
    const duration = reducedMotion ? 0 : Number(nav.dataset.duration) || 400;
    const easing = nav.dataset.easing || 'ease';
    const closeEasing = nav.dataset.easing2 || easing;
    const home = menu.parentNode;
    const marker = document.createComment('nav menu');
    home.insertBefore(marker, menu);
    const footerBar = nav.querySelector('.dropdown-footer-wrapper.tablet');

    const overlay = document.createElement('div');
    overlay.className = 'w-nav-overlay';
    overlay.id = `w-nav-overlay-${index}`;
    nav.appendChild(overlay);

    button.setAttribute('aria-label', 'menu');
    button.setAttribute('role', 'button');
    button.tabIndex = 0;
    button.setAttribute('aria-controls', overlay.id);
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    $$('.w-nav-brand', nav).forEach((brand) => brand.setAttribute('aria-label', 'home'));

    let open = false;
    let timer;

    const markOpen = (state) => {
      $$('.w-dropdown', menu).forEach((el) => el.classList.toggle('w--nav-dropdown-open', state));
      $$('.w-dropdown-toggle', menu).forEach((el) => el.classList.toggle('w--nav-dropdown-toggle-open', state));
      $$('.w-dropdown-list', menu).forEach((el) => el.classList.toggle('w--nav-dropdown-list-open', state));
      $$('.w-nav-link', menu).forEach((el) => el.classList.toggle('w--nav-link-open', state));
    };

    const restore = () => {
      overlay.style.display = '';
      overlay.style.height = '';
      menu.removeAttribute('data-nav-menu-open');
      menu.style.transition = '';
      menu.style.transform = '';
      marker.after(menu);
      markOpen(false);
    };

    const setOpen = (state, animate = true) => {
      if (state === open) return;
      open = state;
      clearTimeout(timer);
      button.classList.toggle('w--open', open);
      button.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-menu-open', open);
      const ms = animate ? duration : 0;

      if (footerBar) {
        if (open) {
          footerBar.style.display = 'block';
          requestAnimationFrame(() => (footerBar.style.opacity = '1'));
        } else {
          footerBar.style.opacity = '0';
          setTimeout(() => !open && (footerBar.style.display = 'none'), reducedMotion ? 0 : 200);
        }
      }

      if (open) {
        // The menu is taller than a phone screen once a dropdown is expanded, so the overlay scrolls.
        overlay.style.display = 'block';
        overlay.style.height = `${Math.max(0, window.innerHeight - nav.getBoundingClientRect().bottom)}px`;
        overlay.appendChild(menu);
        menu.setAttribute('data-nav-menu-open', '');
        markOpen(true);
        menu.style.transition = 'none';
        menu.style.transform = `translateY(-${menu.offsetHeight}px)`;
        void menu.offsetHeight;
        menu.style.transition = `transform ${ms}ms ${easing}`;
        menu.style.transform = 'translateY(0px)';
      } else {
        dropdowns.forEach((dropdown) => menu.contains(dropdown.root) && dropdown.set(false));
        menu.style.transition = `transform ${ms}ms ${closeEasing}`;
        menu.style.transform = `translateY(-${menu.offsetHeight}px)`;
        timer = setTimeout(restore, ms);
      }
    };

    button.addEventListener('click', () => setOpen(!open));
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setOpen(!open);
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && open) {
        setOpen(false);
        button.focus();
      }
    });
    // close when a link is followed or when the page is tapped outside the menu
    menu.addEventListener('click', (event) => {
      if (open && event.target.closest('a[href]')) setOpen(false);
    });
    document.addEventListener('click', (event) => {
      if (open && !menu.contains(event.target) && !button.contains(event.target)) setOpen(false);
    });
    window.addEventListener('resize', () => {
      if (!open) return;
      if (window.innerWidth > collapseAt) setOpen(false, false);
      else overlay.style.height = `${Math.max(0, window.innerHeight - nav.getBoundingClientRect().bottom)}px`;
    });
  });
}

/* --------------------------------------------------------------------- tabs */

function initTabs() {
  $$('.w-tabs').forEach((tabs) => {
    const n = uid++;
    const menu = tabs.querySelector(':scope > .w-tab-menu');
    const content = tabs.querySelector(':scope > .w-tab-content');
    if (!menu || !content) return;
    const links = $$(':scope > .w-tab-link', menu);
    const panes = $$(':scope > .w-tab-pane', content);
    const fadeIn = reducedMotion ? 0 : Number(tabs.dataset.durationIn) || 0;
    const fadeOut = reducedMotion ? 0 : Number(tabs.dataset.durationOut) || 0;
    const easing = tabs.dataset.easing || 'ease';
    let timer;

    menu.setAttribute('role', 'tablist');
    links.forEach((link, i) => {
      const pane = panes.find((p) => p.dataset.wTab === link.dataset.wTab);
      const active = link.classList.contains('w--current');
      link.id = `w-tabs-${n}-data-w-tab-${i}`;
      link.setAttribute('role', 'tab');
      link.setAttribute('aria-selected', String(active));
      if (!active) link.tabIndex = -1;
      if (pane) {
        pane.id = `w-tabs-${n}-data-w-pane-${i}`;
        pane.setAttribute('role', 'tabpanel');
        pane.setAttribute('aria-labelledby', link.id);
        link.setAttribute('href', `#${pane.id}`);
        link.setAttribute('aria-controls', pane.id);
      }
    });

    const show = (link) => {
      if (link.classList.contains('w--current')) return;
      const previous = panes.find((p) => p.classList.contains('w--tab-active'));
      const next = panes.find((p) => p.dataset.wTab === link.dataset.wTab);
      links.forEach((l) => {
        const on = l === link;
        l.classList.toggle('w--current', on);
        l.setAttribute('aria-selected', String(on));
        if (on) l.removeAttribute('tabindex');
        else l.tabIndex = -1;
      });
      tabs.dataset.current = link.dataset.wTab;
      clearTimeout(timer);
      const swap = () => {
        panes.forEach((p) => {
          p.classList.toggle('w--tab-active', p === next);
          if (p !== next) p.removeAttribute('style');
        });
        if (!next) return;
        next.style.opacity = '0';
        void next.offsetHeight;
        next.style.transition = `all, opacity ${fadeIn}ms ${easing}`;
        next.style.opacity = '1';
      };
      if (previous && fadeOut) {
        previous.style.transition = `all, opacity ${fadeOut}ms ${easing}`;
        previous.style.opacity = '0';
        timer = setTimeout(swap, fadeOut);
      } else swap();
    };

    links.forEach((link, i) => {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        show(link);
      });
      link.addEventListener('keydown', (event) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        let target;
        if (step) target = links[(i + step + links.length) % links.length];
        else if (event.key === 'Home') target = links[0];
        else if (event.key === 'End') target = links[links.length - 1];
        if (!target) return;
        event.preventDefault();
        show(target);
        target.focus();
      });
    });
  });
}

/* ------------------------------------------------------------------- slider */

function initSliders() {
  $$('.w-slider').forEach((slider) => {
    const n = uid++;
    const mask = slider.querySelector('.w-slider-mask');
    if (!mask) return;
    const slides = $$(':scope > .w-slide', mask);
    const left = slider.querySelector('.w-slider-arrow-left');
    const right = slider.querySelector('.w-slider-arrow-right');
    const dotsHost = slider.querySelector('.w-slider-nav');
    const duration = reducedMotion ? 0 : Number(slider.dataset.duration) || 500;
    const easing = slider.dataset.easing || 'ease';
    const infinite = slider.dataset.infinite === 'true';
    const spacing = Number(slider.dataset.navSpacing ?? 3);
    const swipe = slider.dataset.disableSwipe !== 'true';
    let index = 0;

    slider.setAttribute('role', 'region');
    slider.setAttribute('aria-label', 'carousel');
    mask.id = `w-slider-mask-${n}`;
    slides.forEach((slide, i) => {
      slide.setAttribute('role', 'group');
      slide.setAttribute('aria-label', `${i + 1} of ${slides.length}`);
    });
    [left, right].forEach((arrow) => {
      if (!arrow) return;
      arrow.setAttribute('role', 'button');
      arrow.tabIndex = 0;
      arrow.setAttribute('aria-controls', mask.id);
    });
    left?.setAttribute('aria-label', 'previous slide');
    right?.setAttribute('aria-label', 'next slide');

    const dots = dotsHost
      ? slides.map((_, i) => {
          const dot = document.createElement('div');
          dot.className = 'w-slider-dot';
          dot.setAttribute('aria-label', `Show slide ${i + 1} of ${slides.length}`);
          dot.setAttribute('role', 'button');
          dot.tabIndex = 0;
          dot.style.marginLeft = dot.style.marginRight = `${spacing}px`;
          dotsHost.appendChild(dot);
          return dot;
        })
      : [];

    const go = (target, animate = true) => {
      const last = slides.length - 1;
      if (infinite) index = (target + slides.length) % slides.length;
      else index = Math.max(0, Math.min(last, target));
      const offset = -index * mask.clientWidth;
      slides.forEach((slide, i) => {
        slide.style.transition = animate ? `transform ${duration}ms ${easing}` : 'none';
        slide.style.transform = `translateX(${offset}px)`;
        if (i === index) slide.removeAttribute('aria-hidden');
        else slide.setAttribute('aria-hidden', 'true');
        slide.inert = i !== index;
      });
      dots.forEach((dot, i) => {
        dot.classList.toggle('w-active', i === index);
        dot.setAttribute('aria-pressed', String(i === index));
      });
    };

    const press = (el, action) => {
      if (!el) return;
      el.addEventListener('click', action);
      el.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          action();
        }
      });
    };
    press(left, () => go(index - 1));
    press(right, () => go(index + 1));
    dots.forEach((dot, i) => press(dot, () => go(i)));

    if (swipe) {
      let startX = null;
      mask.addEventListener('touchstart', (event) => (startX = event.touches[0].clientX), { passive: true });
      mask.addEventListener(
        'touchend',
        (event) => {
          if (startX === null) return;
          const dx = event.changedTouches[0].clientX - startX;
          startX = null;
          if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
        },
        { passive: true },
      );
    }

    if (slider.dataset.autoplay === 'true') {
      const delay = Number(slider.dataset.delay) || 4000;
      let timer = setInterval(() => go(index + 1), delay);
      slider.addEventListener('mouseenter', () => clearInterval(timer));
      slider.addEventListener('mouseleave', () => (timer = setInterval(() => go(index + 1), delay)));
    }

    window.addEventListener('resize', () => go(index, false));
    go(0, false);
  });
}

/* ---------------------------------------------------------------------- FAQ */

const ICON_FRAMES = [
  { transform: 'rotate(0deg)', offset: 0 },
  { transform: 'rotate(0deg)', offset: 8 / 34, easing: 'cubic-bezier(0.333, 0, 0.667, 1)' },
  { transform: 'rotate(107deg)', offset: 21 / 34, easing: 'cubic-bezier(0.333, 0, 0.667, 1)' },
  { transform: 'rotate(90deg)', offset: 25 / 34 },
  { transform: 'rotate(90deg)', offset: 1 },
];

function initFaq() {
  $$('[data-faq]').forEach((item) => {
    const head = item.firstElementChild;
    const answer = item.querySelector('[data-faq-answer]');
    const bar = item.querySelector('.faq-icon-v');
    if (!head || !answer) return;
    let open = item.classList.contains('is-open');
    let running;

    answer.id ||= `faq-answer-${uid++}`;
    head.setAttribute('role', 'button');
    head.tabIndex = 0;
    head.setAttribute('aria-controls', answer.id);
    head.setAttribute('aria-expanded', String(open));

    const toggle = () => {
      open = !open;
      head.setAttribute('aria-expanded', String(open));
      const from = answer.getBoundingClientRect().height;
      item.classList.toggle('is-open', open);
      running?.cancel();
      const to = open ? answer.scrollHeight : 0;
      if (!reducedMotion) {
        running = answer.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 300, easing: 'linear' });
        bar?.animate(ICON_FRAMES, { duration: open ? 100 : 150, direction: open ? 'normal' : 'reverse' });
      }
    };
    item.addEventListener('click', (event) => {
      if (event.target.closest('a[href]')) return;
      toggle();
    });
    head.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggle();
      }
    });
  });
}

/* ------------------------------------------------ article hero image parallax */

function initHeroParallax() {
  const sections = $$('.subpage-hero-image-section').filter((s) => s.querySelector('.subpage-hero-image'));
  if (!sections.length || reducedMotion) return;
  const state = sections.map((section) => ({ section, image: section.querySelector('.subpage-hero-image'), y: null }));
  let frame = null;

  // 0 while the section is just below the viewport, 1 once it has scrolled out above it
  const target = (section) => {
    const rect = section.getBoundingClientRect();
    const view = window.innerHeight;
    return Math.min(1, Math.max(0, (view - rect.top) / (view + rect.height))) * 100;
  };
  const tick = () => {
    frame = null;
    let moving = false;
    state.forEach((s) => {
      const goal = target(s.section);
      s.y = s.y === null ? goal : s.y + (goal - s.y) * 0.5;
      if (Math.abs(goal - s.y) < 0.05) s.y = goal;
      else moving = true;
      s.image.style.transform = `translate3d(0px, ${s.y.toFixed(3)}px, 0px) scale3d(1.2, 1.2, 1)`;
    });
    if (moving) frame = requestAnimationFrame(tick);
  };
  const request = () => (frame ??= requestAnimationFrame(tick));
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request);
  // the section grows when its image arrives, which changes the offset without any scroll
  const observer = new ResizeObserver(request);
  sections.forEach((section) => observer.observe(section));
  request();
}

/* -------------------------------------------------------------------- forms */

// Cloudflare Turnstile is used only when the build was given PUBLIC_TURNSTILE_SITE_KEY.
// Its script is fetched the first time a visitor touches a form, not on page load.
const turnstileKey = document.body.dataset.turnstileSitekey;
let turnstileApi;

function loadTurnstile() {
  turnstileApi ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => reject(new Error('Turnstile did not load'));
    document.head.appendChild(script);
  });
  return turnstileApi;
}

async function turnstileToken(form) {
  const api = await loadTurnstile();
  let holder = form.querySelector('.turnstile-holder');
  if (!holder) {
    holder = document.createElement('div');
    holder.className = 'turnstile-holder';
    form.appendChild(holder);
  }
  holder.replaceChildren();
  return new Promise((resolve, reject) => {
    api.render(holder, {
      sitekey: turnstileKey,
      appearance: 'interaction-only',
      callback: resolve,
      'error-callback': () => reject(new Error('Turnstile failed')),
    });
  });
}

function initForms() {
  $$('.w-form form').forEach((form) => {
    const wrapper = form.closest('.w-form');
    const done = wrapper.querySelector('.w-form-done');
    const fail = wrapper.querySelector('.w-form-fail');
    const submit = form.querySelector('[type="submit"]');
    const label = submit?.value;

    if (turnstileKey) form.addEventListener('focusin', () => loadTurnstile().catch(() => {}), { once: true });

    // a field people never see; a robot that fills every input gives itself away (functions/api/forms.ts)
    const trap = document.createElement('input');
    trap.type = 'text';
    trap.name = 'ml_extra';
    trap.tabIndex = -1;
    trap.autocomplete = 'off';
    trap.hidden = true;
    trap.setAttribute('aria-hidden', 'true');
    form.appendChild(trap);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (form.dataset.busy) return;
      form.dataset.busy = '1';
      if (fail) fail.style.display = 'none';
      if (submit?.dataset.wait) submit.value = submit.dataset.wait;

      const fields = Object.fromEntries(new FormData(form).entries());
      delete fields['cf-turnstile-response'];
      let ok = false;
      try {
        const token = turnstileKey ? await turnstileToken(form) : undefined;
        const response = await fetch(form.action, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ form: form.dataset.name || form.name || '', page: location.pathname, fields, token, elapsed: Math.round(performance.now()) }),
        });
        ok = response.ok;
      } catch {
        ok = false;
      }

      delete form.dataset.busy;
      if (submit && label !== undefined) submit.value = label;
      if (!ok) {
        if (fail) fail.style.display = 'block';
        return;
      }
      window.dataLayer?.push({ event: 'form_submit', form_name: form.dataset.name || '' });
      const redirect = form.dataset.redirect;
      if (redirect) {
        location.href = redirect;
        return;
      }
      form.style.display = 'none';
      if (done) done.style.display = 'block';
    });
  });
}

/* ------------------------------------------------------------------- extras */

function initSmoothAnchors() {
  // "Get a demo" buttons scroll to the form without adding #demo-form to the URL
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href="#demo-form"]');
    if (!link) return;
    const form = document.getElementById('demo-form');
    if (!form) return;
    event.preventDefault();
    form.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  });
}

function initLegacyBlogPaging() {
  // old Webflow pagination links: /blog?c702de9b_page=3  ->  /blog/3
  if (location.pathname.replace(/\/$/, '') !== '/blog') return;
  const page = Number(new URLSearchParams(location.search).get('c702de9b_page'));
  if (page > 1) location.replace(`/blog/${page}`);
}

initLegacyBlogPaging();
initDropdowns();
initNav();
initTabs();
initSliders();
initFaq();
initHeroParallax();
initForms();
initSmoothAnchors();
