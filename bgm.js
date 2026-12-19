/* kiba.bio - backsound (Timeless - Instrumental) + layar sambutan "Masuk" */
(() => {
  'use strict';

  const SRC = 'assets/timeless-instrumental.mp3';
  const KEY_PREF = 'bgm-pref';   // 'off' jika pengunjung memilih tanpa musik / menjeda
  const KEY_TIME = 'bgm-time';   // posisi lagu, supaya lanjut mulus antar halaman
  const KEY_GATE = 'gate-ok';    // layar sambutan sudah dilewati pada kunjungan ini
  const TARGET_VOLUME = 0.45;

  const root = document.documentElement;
  const audio = new Audio(SRC);
  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0;

  const store = {
    get: (s, k) => { try { return s.getItem(k); } catch (_) { return null; } },
    set: (s, k, v) => { try { s.setItem(k, v); } catch (_) {} },
  };

  let wantsPlay = store.get(localStorage, KEY_PREF) !== 'off';
  let resumeAfterHidden = false;
  let fadeTimer = 0;

  /* Lanjutkan dari posisi terakhir (mis. pindah dari beranda ke KibaAI) */
  const savedTime = parseFloat(store.get(sessionStorage, KEY_TIME) || '0');
  audio.addEventListener('loadedmetadata', () => {
    if (savedTime > 0 && savedTime < audio.duration) {
      try { audio.currentTime = savedTime; } catch (_) {}
    }
  });

  /* Tombol mengambang */
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'bgm-btn';
  btn.setAttribute('aria-label', 'Putar atau jeda musik latar');
  btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML =
    '<span class="bgm-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
    '<span class="bgm-label">Timeless (Instrumental)</span>';
  document.body.appendChild(btn);

  const render = () => {
    const playing = !audio.paused;
    btn.classList.toggle('is-playing', playing);
    btn.setAttribute('aria-pressed', String(playing));
    btn.title = playing ? 'Jeda musik' : 'Putar musik';
  };

  const fadeTo = (target, ms) => {
    clearInterval(fadeTimer);
    const from = audio.volume;
    const t0 = performance.now();
    fadeTimer = setInterval(() => {
      const t = Math.min(1, (performance.now() - t0) / ms);
      audio.volume = Math.max(0, Math.min(1, from + (target - from) * t));
      if (t >= 1) clearInterval(fadeTimer);
    }, 50);
  };

  const start = () => {
    const p = audio.play();
    if (!p || typeof p.then !== 'function') { render(); return Promise.resolve(true); }
    return p.then(() => { fadeTo(TARGET_VOLUME, 2200); render(); return true; })
            .catch(() => { render(); return false; });
  };

  const stop = () => {
    clearInterval(fadeTimer);
    audio.pause();
    render();
  };

  btn.addEventListener('click', () => {
    if (audio.paused) {
      wantsPlay = true;
      store.set(localStorage, KEY_PREF, 'on');
      start();
    } else {
      wantsPlay = false;
      store.set(localStorage, KEY_PREF, 'off');
      stop();
    }
  });

  /* Cadangan: jika autoplay diblokir, mulai di interaksi pertama */
  const EVENTS = ['pointerdown', 'keydown', 'touchend'];
  const onFirstInteraction = (e) => {
    if (e.target && e.target.closest && e.target.closest('.bgm-btn, .gate')) return;
    if (!wantsPlay) return;
    start().then((ok) => { if (ok) detach(); });
  };
  const attach = () => EVENTS.forEach((n) => document.addEventListener(n, onFirstInteraction, true));
  const detach = () => EVENTS.forEach((n) => document.removeEventListener(n, onFirstInteraction, true));

  audio.addEventListener('play', () => { btn.classList.remove('needs-tap'); render(); });
  audio.addEventListener('pause', render);

  /* Layar sambutan: klik "Masuk" = izin dari browser untuk langsung memutar lagu */
  const openGate = () => {
    const gate = document.createElement('div');
    gate.className = 'gate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.setAttribute('aria-labelledby', 'gate-title');
    gate.innerHTML =
      '<div class="gate__stars" aria-hidden="true"></div>' +
      '<div class="gate__orbit" aria-hidden="true">' +
        '<span class="ring ring--back"></span>' +
        '<div class="planet"><span class="planet__tex"></span></div>' +
        '<span class="ring ring--front"></span>' +
      '</div>' +
      '<div class="gate__copy">' +
        '<div class="gate__kicker">Kiba.Bio &middot; Orbit Edition</div>' +
        '<h2 class="gate__title" id="gate-title">Selamat <em>datang</em></h2>' +
        '<p class="gate__sub">Situs ini ditemani musik latar. Tekan masuk untuk mulai menjelajah.</p>' +
        '<div class="gate__actions">' +
          '<button class="btn-primary gate__enter" type="button">Masuk dengan musik &#9835;</button>' +
          '<button class="gate__skip" type="button">Masuk tanpa musik</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(gate);
    root.style.overflow = 'hidden';

    const enterBtn = gate.querySelector('.gate__enter');
    const skipBtn = gate.querySelector('.gate__skip');

    const close = () => {
      store.set(sessionStorage, KEY_GATE, '1');
      gate.classList.add('is-leaving');
      root.classList.remove('gate-pending');
      root.style.overflow = '';
      setTimeout(() => gate.remove(), 900);
    };

    enterBtn.addEventListener('click', () => {
      wantsPlay = true;
      store.set(localStorage, KEY_PREF, 'on');
      start();          // dipanggil langsung di dalam klik, jadi tidak diblokir
      close();
    });
    skipBtn.addEventListener('click', () => {
      wantsPlay = false;
      store.set(localStorage, KEY_PREF, 'off');
      render();
      close();
    });

    root.classList.remove('gate-pending');
    root.classList.add('gate-open');
    enterBtn.focus({ preventScroll: true });
  };

  if (!store.get(sessionStorage, KEY_GATE)) {
    render();
    openGate();
  } else if (wantsPlay) {
    start().then((ok) => {
      if (!ok) {
        btn.classList.add('needs-tap');
        attach();
      }
    });
  } else {
    render();
  }

  /* Simpan posisi, dan jeda otomatis saat tab disembunyikan */
  const saveTime = () => store.set(sessionStorage, KEY_TIME, String(audio.currentTime || 0));
  window.addEventListener('pagehide', saveTime);
  setInterval(saveTime, 1500);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      saveTime();
      if (!audio.paused) { resumeAfterHidden = true; audio.pause(); }
    } else if (resumeAfterHidden && wantsPlay) {
      resumeAfterHidden = false;
      start();
    }
  });
})();
