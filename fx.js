/* kiba.bio - efek interaktif Orbit Edition (tanpa library, tanpa dependensi) */
(() => {
  'use strict';

  const root = document.documentElement;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  /* 1. Muncul perlahan saat di-scroll */
  const reveals = $$('.reveal');
  reveals.forEach((el) => {
    const d = el.dataset.delay;
    if (d) el.style.setProperty('--delay', d + 's');
  });
  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('in'));
  }

  /* 2. Riak (ripple) pada tombol */
  const RIPPLE_SEL = 'button, .btn-primary, .btn-secondary, .social-btn, .ubah-foto-btn, .theme-btn, .chat-send-btn, .chat-reset-btn';
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest(RIPPLE_SEL);
    if (!el || el.disabled) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--ripple-x', (e.clientX - r.left) + 'px');
    el.style.setProperty('--ripple-y', (e.clientY - r.top) + 'px');
    el.classList.remove('is-rippling');
    void el.offsetWidth;
    el.classList.add('is-rippling');
    setTimeout(() => el.classList.remove('is-rippling'), 600);
  }, { passive: true });

  /* 3. Kartu 3D yang miring mengikuti kursor + cahaya sorot */
  if (fine && !reduce) {
    $$('.tilt').forEach((el) => {
      const strength = parseFloat(el.dataset.tilt || '10');
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.style.setProperty('--ty', ((x - 0.5) * strength).toFixed(2) + 'deg');
        el.style.setProperty('--tx', ((0.5 - y) * strength).toFixed(2) + 'deg');
        el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      });
      el.addEventListener('pointerleave', () => {
        el.style.setProperty('--tx', '0deg');
        el.style.setProperty('--ty', '0deg');
      });
    });
  }

  /* 4. Perangkat hero ikut miring + parallax batu & planet */
  const stage = document.querySelector('.stage');
  const device = document.querySelector('.device');
  const orbits = $$('.orbit');
  if (stage && device && fine && !reduce) {
    let raf = 0;
    let nx = 0;
    let ny = 0;
    const apply = () => {
      raf = 0;
      device.style.setProperty('--ry', (-4 + nx * 7).toFixed(2) + 'deg');
      device.style.setProperty('--rx', (3 - ny * 6).toFixed(2) + 'deg');
      orbits.forEach((o) => {
        o.style.setProperty('--px', nx.toFixed(3));
        o.style.setProperty('--py', ny.toFixed(3));
      });
    };
    stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(apply);
    });
    stage.addEventListener('pointerleave', () => {
      nx = 0;
      ny = 0;
      if (!raf) raf = requestAnimationFrame(apply);
    });
  }

  /* 5. Planet berputar sendiri dan bisa diseret */
  const planets = $$('.planet').map((el) => {
    const tex = el.querySelector('.planet__tex');
    return {
      el,
      tex,
      x: Math.random() * 600,
      speed: parseFloat(el.dataset.speed || '14'),
      vel: 0,
      dragging: false,
      lastX: 0,
      visible: true,
    };
  });

  const paint = (p) => {
    if (!p.tex) return;
    p.tex.style.backgroundPosition = (-p.x).toFixed(1) + 'px 0, 50% 50%';
  };
  planets.forEach(paint);

  if ('IntersectionObserver' in window) {
    const vis = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const p = planets.find((q) => q.el === entry.target);
        if (p) p.visible = entry.isIntersecting;
      });
    });
    planets.forEach((p) => vis.observe(p.el));
  }

  planets.forEach((p) => {
    if (!p.el.hasAttribute('data-drag')) return;
    p.el.addEventListener('pointerdown', (e) => {
      p.dragging = true;
      p.lastX = e.clientX;
      p.vel = 0;
      p.el.classList.add('is-dragging');
      try { p.el.setPointerCapture(e.pointerId); } catch (_) {}
    });
    p.el.addEventListener('pointermove', (e) => {
      if (!p.dragging) return;
      const dx = e.clientX - p.lastX;
      p.lastX = e.clientX;
      p.x -= dx * 1.2;
      p.vel = -dx * 0.9;
      paint(p);
    });
    const end = () => {
      p.dragging = false;
      p.el.classList.remove('is-dragging');
    };
    p.el.addEventListener('pointerup', end);
    p.el.addEventListener('pointercancel', end);
  });

  if (planets.length) {
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      planets.forEach((p) => {
        if (!p.visible || p.dragging) return;
        p.x += (reduce ? 0 : p.speed * dt) + p.vel;
        p.vel *= 0.93;
        if (Math.abs(p.vel) < 0.02) p.vel = 0;
        paint(p);
      });
      requestAnimationFrame(tick);
    };
    if (!reduce) requestAnimationFrame(tick);
  }

  /* 6. Progress scroll, penghitung seksi, dan menu aktif */
  const progress = document.querySelector('.nav-progress');
  const counter = document.getElementById('nav-count');
  const sections = $$('[data-section]');
  const navLinks = $$('.topbar-nav a[href^="#"]');
  if (progress || counter || navLinks.length) {
    let ticking = false;
    const onScroll = () => {
      ticking = false;
      const max = root.scrollHeight - root.clientHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, root.scrollTop / max)) : 0;
      if (progress) progress.style.width = (ratio * 100).toFixed(2) + '%';
      let idx = 0;
      sections.forEach((s, i) => {
        if (s.getBoundingClientRect().top <= window.innerHeight * 0.4) idx = i;
      });
      if (counter && sections.length) {
        counter.textContent = String(idx + 1).padStart(2, '0') + ' / ' + String(sections.length).padStart(2, '0');
      }
      const activeId = sections[idx] ? sections[idx].id : '';
      navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + activeId));
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(onScroll);
      }
    }, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();
  }

  /* 7. Animasi kecil saat tombol tema ditekan */
  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      themeBtn.classList.remove('is-switching');
      void themeBtn.offsetWidth;
      themeBtn.classList.add('is-switching');
    });
  }
})();
