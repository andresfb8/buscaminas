/* Buscaminas — interfaz, sonido, persistencia y duelo 1v1. */
(function () {
  'use strict';

  const E = window.MineEngine;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const LONG_PRESS_MS = 380;
  const LS_PREFS = 'bm.prefs.v1';
  const LS_STATS = 'bm.stats.v1';
  const LS_GAMES = 'bm.games.v1';
  const LS_COACH = 'bm.coach.v1';
  const SS_DUEL = 'bm.duel.v1';
  const LS_DAILY = 'bm.daily.v1';
  const LS_GROUP = 'bm.group.v1';

  const ICON = {
    flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 21V3.8"/><path d="M6.5 4.3l11.6 4.3-11.6 4.3z" fill="currentColor"/></svg>',
    mine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.6"/><path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3M5.4 5.4l2.1 2.1M16.5 16.5l2.1 2.1M18.6 5.4l-2.1 2.1M7.5 16.5l-2.1 2.1"/><circle cx="10.3" cy="10.3" r="1.1" fill="currentColor" stroke="none"/></svg>',
    mineBig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.6"/><path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3M5.4 5.4l2.1 2.1M16.5 16.5l2.1 2.1M18.6 5.4l-2.1 2.1M7.5 16.5l-2.1 2.1"/><circle cx="10.3" cy="10.3" r="1.1" fill="currentColor" stroke="none"/></svg>',
    wrongFlag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20.5V4.5"/><path d="M5 4.9l9.6 3.6-9.6 3.6z" fill="currentColor" stroke="none" opacity=".38"/><path d="M13 13l6.8 6.8M19.8 13L13 19.8" stroke-width="2.7"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 01-8 0V4z"/><path d="M8 5.5H5.2c0 2.6 1 4.4 2.8 4.9M16 5.5h2.8c0 2.6-1 4.4-2.8 4.9"/><path d="M12 13v3.5M8.5 20h7M10 16.5h4"/></svg>',
  };

  /* ============================================================
     Utilidades
     ============================================================ */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function loadJSON(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function saveJSON(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* almacenamiento lleno o bloqueado */ } }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.min(359999, sec | 0));
    const m = Math.floor(sec / 60), s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function retrigger(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function shakeEl(el) { retrigger(el, 'shake'); }
  function busy(btn, text) {
    if (!btn.dataset.html) btn.dataset.html = btn.innerHTML;
    if (text) btn.innerHTML = escapeHtml(text);
    else btn.innerHTML = btn.dataset.html;
  }
  function setRaceNote(text) {
    const el = $('#race-note'); if (!el) return;
    if (text) { el.textContent = text; el.hidden = false; } else el.hidden = true;
  }

  /* ============================================================
     Preferencias, estadísticas y partidas guardadas
     ============================================================ */
  const storedPrefs = loadJSON(LS_PREFS, {}) || {};
  // La lupa queda desactivada por defecto; descarta el valor activado automáticamente en versiones anteriores.
  if (storedPrefs.prefsVer !== 2) delete storedPrefs.tapLoupe;
  const prefs = Object.assign({
    theme: 'system', sound: true, haptics: true, noGuess: true, flagMode: false,
    level: 'beginner', duelLevel: 'beginner', groupLevel: 'intermediate', duelOpening: 'shown', duelMineRule: 'end', tapLoupe: false, prefsVer: 2, name: 'Jugador',
  }, storedPrefs);
  prefs.prefsVer = 2;
  function savePrefs() { saveJSON(LS_PREFS, prefs); notifyAccountDataChanged(); }

  const blankStats = () => ({ played: 0, won: 0, streak: 0, bestStreak: 0, best: null });
  const stats = loadJSON(LS_STATS, null) || {};
  for (const k of E.LEVEL_ORDER) stats[k] = Object.assign(blankStats(), stats[k] || {});
  function notifyAccountDataChanged() {
    try { if (window.BMAccount && typeof window.BMAccount.dataChanged === 'function') window.BMAccount.dataChanged(); } catch (e) {}
  }
  function saveStats() { saveJSON(LS_STATS, stats); notifyAccountDataChanged(); }

  let savedGames = loadJSON(LS_GAMES, {}) || {};
  function saveGames() { saveJSON(LS_GAMES, savedGames); }

  let coachDone = loadJSON(LS_COACH, false) === true;
  function setCoachDone(v) { coachDone = v; saveJSON(LS_COACH, v); }

  /* ============================================================
     Tema
     ============================================================ */
  const mqlDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  function resolvedTheme() { return prefs.theme === 'system' ? (mqlDark.matches ? 'dark' : 'light') : prefs.theme; }
  function applyTheme() {
    const t = resolvedTheme();
    document.documentElement.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0D1814' : '#EFE6D4');
    $$('#theme-seg button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeChoice === prefs.theme)));
  }
  if (mqlDark.addEventListener) mqlDark.addEventListener('change', () => { if (prefs.theme === 'system') applyTheme(); });

  /* ============================================================
     Sonido y vibración (WebAudio, sin archivos)
     ============================================================ */
  const Sound = (function () {
    let ctx = null;
    function ensure() {
      if (ctx) { if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} } return ctx; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { ctx = null; }
      return ctx;
    }
    function tone(freq, dur, opts) {
      if (!prefs.sound) return;
      const c = ensure(); if (!c) return;
      opts = opts || {};
      const type = opts.type || 'sine', gain = opts.gain == null ? 0.05 : opts.gain;
      const when = opts.when || 0, to = opts.to || null;
      try {
        const t0 = c.currentTime + when;
        const osc = c.createOscillator(), g = c.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g); g.connect(c.destination);
        osc.start(t0); osc.stop(t0 + dur + 0.03);
      } catch (e) {}
    }
    function noise(dur, gain, when) {
      if (!prefs.sound) return;
      const c = ensure(); if (!c) return;
      try {
        const t0 = c.currentTime + (when || 0);
        const len = Math.floor(c.sampleRate * dur);
        const buf = c.createBuffer(1, len, c.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = c.createBufferSource(); src.buffer = buf;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
        const g = c.createGain(); g.gain.value = gain || 0.05;
        src.connect(f); f.connect(g); g.connect(c.destination);
        src.start(t0);
      } catch (e) {}
    }
    return {
      unlock() { if (prefs.sound) ensure(); },
      click() { tone(440, 0.035, { type: 'sine', gain: 0.03 }); },
      reveal(n) { tone(520 + Math.min(n || 1, 4) * 28, 0.06, { type: 'triangle', gain: 0.045, to: 430 }); },
      flag() { tone(640, 0.07, { type: 'triangle', gain: 0.055, to: 880 }); },
      unflag() { tone(560, 0.06, { type: 'triangle', gain: 0.04, to: 400 }); },
      chord() { tone(500, 0.05, { type: 'triangle', gain: 0.045 }); tone(700, 0.07, { type: 'triangle', gain: 0.045, when: 0.05 }); },
      nudge() { tone(200, 0.07, { type: 'sine', gain: 0.03 }); },
      tick() { tone(620, 0.055, { type: 'sine', gain: 0.055 }); },
      go() { tone(880, 0.16, { type: 'triangle', gain: 0.065 }); tone(1320, 0.22, { type: 'triangle', gain: 0.045, when: 0.04 }); },
      penalty() { tone(230, 0.18, { type: 'sawtooth', gain: 0.05, to: 100 }); noise(0.14, 0.035); },
      win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.24, { type: 'triangle', gain: 0.055, when: i * 0.095 })); },
      lose() { tone(190, 0.42, { type: 'sawtooth', gain: 0.05, to: 55 }); noise(0.32, 0.05); },
    };
  })();
  function buzz(pattern) {
    if (!prefs.haptics) return;
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }

  /* ============================================================
     Toast, confeti, portapapeles
     ============================================================ */
  let toastTimer = null;
  function toast(msg, ms) {
    const el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2300);
  }
  function confetti(count) {
    const wrap = $('#confetti'); if (!wrap) return;
    const colors = ['#E4572E', '#E0A32E', '#234739', '#2E63C8', '#FBF6EB', '#FF8A66', '#2E7A48'];
    wrap.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const b = document.createElement('i');
      b.style.left = (4 + Math.random() * 92) + 'vw';
      b.style.background = colors[i % colors.length];
      b.style.width = (5 + Math.random() * 5).toFixed(1) + 'px';
      b.style.height = (8 + Math.random() * 8).toFixed(1) + 'px';
      b.style.setProperty('--dx', (Math.random() * 140 - 70).toFixed(0) + 'px');
      b.style.setProperty('--rot', (Math.random() * 900 - 450).toFixed(0) + 'deg');
      b.style.setProperty('--dur', (1.9 + Math.random() * 1.3).toFixed(2) + 's');
      b.style.setProperty('--delay', (Math.random() * 0.25).toFixed(2) + 's');
      wrap.appendChild(b);
    }
    setTimeout(() => { wrap.innerHTML = ''; }, 3900);
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, ta.value.length);
      const ok = document.execCommand('copy'); document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  /* ============================================================
     Estado general
     ============================================================ */
  const state = {
    g: null, cellEls: [], level: E.LEVELS[prefs.level] ? prefs.level : 'beginner',
    mode: 'solo', race: null, review: null,
    soloBase: 0, soloStart: null,
    resultToken: 0, layoutKey: null, faceMood: 'calm', resizeQueued: false,
  };

  const duel = {
    code: null, playerId: null, role: null, name: 'Jugador', room: null, rev: 0,
    offset: 0, hasOffset: false, offline: false, hostOffline: false, guestOnline: null,
    hostRoom: null, lastHostAt: 0,
    progressTimer: null, pendingRevealed: -1, lastSentRevealed: -1,
    hostTimer: null, guestTimer: null, finishTimer: null, finishTries: 0,
    race: null, countdownTimer: null, lastCount: null,
    overlayOpen: false, lastFinishedRound: 0, confettiRound: 0,
  };
  const otherRole = (r) => (r === 'host' ? 'guest' : 'host');

  /* ============================================================
     Marcador, reloj, cara
     ============================================================ */
  function setFace(mood) {
    if (state.faceMood === mood) return;
    state.faceMood = mood;
    $('#face-btn').dataset.mood = mood;
  }
  function restoreFace() {
    const g = state.g; if (!g) return;
    if (g.status === 'won') setFace('cool');
    else if (g.status === 'lost') setFace('dead');
    else setFace('calm');
  }
  function updateMineCount(animate) {
    const g = state.g; if (!g) return;
    const left = g.mines - g.flags;
    const txt = left < 0 ? '-' + String(Math.abs(left)).padStart(2, '0') : String(left).padStart(3, '0');
    const mc = $('#mine-count');
    if (mc.textContent !== txt) { mc.textContent = txt; if (animate) retrigger(mc, 'tick'); }
  }
  function updateHud(animate) { updateMineCount(animate); updateClock(); }

  function serverNow() { return Date.now() + duel.offset; }
  function duelElapsed() {
    const r = duel.race; if (!r) return 0;
    if (r.finishedLocal && r.finalTime != null) return r.finalTime;
    const ref = r.frozenAt != null ? r.frozenAt : serverNow();
    const penMs = Number(r.penaltyMs) || 0;
    return Math.max(0, Math.min(359999, Math.floor((ref - r.startAt + penMs) / 1000)));
  }
  function finalizeSoloTimer() {
    const g = state.g;
    if (state.soloStart != null) {
      const t = state.soloBase + Math.floor((Date.now() - state.soloStart) / 1000);
      state.soloStart = null; state.soloBase = t;
      g.elapsed = Math.max(g.elapsed, t);
    }
    return g.elapsed | 0;
  }
  function updateClock() {
    const g = state.g; let t = 0;
    if (state.mode === 'duel-race' && state.race) {
      if (duel.room && duel.room.status === 'finished' && duel.room.progress && duel.room.progress[duel.role]) {
        const pr = duel.room.progress[duel.role];
        if (state.race.finishedLocal && pr.time != null) t = pr.time;
        else if (pr.result) t = pr.time != null ? pr.time : duelElapsed();
        else t = duelElapsed();
      } else t = duelElapsed();
    } else if (g) {
      if (g.status === 'playing' && state.soloStart != null) {
        const cand = state.soloBase + Math.floor((Date.now() - state.soloStart) / 1000);
        if (cand > g.elapsed) g.elapsed = Math.min(359999, cand);
        t = g.elapsed;
      } else t = g.elapsed | 0;
    }
    const txt = fmtTime(t);
    const te = $('#timer');
    if (te && te.textContent !== txt) te.textContent = txt;
  }

  /* ============================================================
     Coach flotante y botón de bandera
     ============================================================ */
  function hideCoach(markDone) {
    const c = $('#coach'); if (c) c.hidden = true;
    if (markDone && !coachDone) setCoachDone(true);
  }
  function updateCoachText() {
    const t = $('#coach-text'); if (!t) return;
    t.textContent = prefs.flagMode ? 'Toca para marcar · Toca un número para despejar' : 'Toca para descubrir · Mantén pulsado para marcar';
  }
  function maybeShowCoach() {
    if (coachDone || state.mode !== 'solo') { hideCoach(false); return; }
    updateCoachText();
    const c = $('#coach'); if (c) c.hidden = false;
  }
  function updateFlagBtn() {
    const b = $('#flag-mode');
    b.setAttribute('aria-pressed', String(!!prefs.flagMode));
    b.title = prefs.flagMode ? 'Modo bandera activado: toca para marcar' : 'Modo bandera: toca para marcar (pulsación larga siempre marca)';
    updateCoachText();
  }

  /* ============================================================
     Selector de nivel (rejilla) — menú y lobby
     ============================================================ */
  function levelOptionHTML(levelKey, showBest) {
    const lv = E.LEVELS[levelKey];
    const st = stats[levelKey] || blankStats();
    const best = showBest ? '<span class="level-opt-best">' + (st.best == null ? 'Sin récord' : 'Récord ' + fmtTime(st.best)) + '</span>' : '';
    return '<span class="level-opt-top"><strong>' + lv.name + '</strong>' +
      '<svg class="level-opt-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' +
      '<span class="level-opt-meta">' + lv.cols + '×' + lv.rows + ' · ' + lv.mines + ' minas</span>' + best;
  }
  function renderSoloLevels() {
    const box = $('#menu-levels'); if (!box) return;
    box.innerHTML = E.LEVEL_ORDER.map((k) => '<button class="level-opt" type="button" data-level="' + k + '" aria-pressed="' + (k === state.level ? 'true' : 'false') + '">' + levelOptionHTML(k, true) + '</button>').join('');
  }
  function renderDuelLevels() {
    const box = $('#duel-levels'); if (!box) return;
    const cur = E.LEVELS[prefs.duelLevel] ? prefs.duelLevel : 'beginner';
    box.innerHTML = E.LEVEL_ORDER.map((k) => '<button class="level-opt" type="button" data-level="' + k + '" aria-pressed="' + (k === cur ? 'true' : 'false') + '">' + levelOptionHTML(k, false) + '</button>').join('');
  }
  function renderGroupLevels() {
    const box = $('#group-levels'); if (!box) return;
    const cur = groupLevelChoice();
    box.innerHTML = E.LEVEL_ORDER.map((k) => '<button class="level-opt" type="button" data-level="' + k + '" aria-pressed="' + (k === cur ? 'true' : 'false') + '">' + levelOptionHTML(k, false) + '</button>').join('');
  }
  function duelOpeningMode() { return prefs.duelOpening === 'covered' ? 'covered' : 'shown'; }
  function renderDuelOpening() {
    const seg = $('#duel-opening'); if (!seg) return;
    const cur = duelOpeningMode();
    $$('#duel-opening button[data-opening]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.opening === cur)));
    const hint = $('#duel-opening-hint');
    if (hint) hint.textContent = cur === 'covered'
      ? 'Empieza todo tapado. Tu primer toque abre la zona segura, igual para los dos y sin riesgo de pisar una mina.'
      : 'Empieza con una zona segura ya descubierta, la misma para los dos.';
  }
  function duelMinePenalty() { return prefs.duelMineRule === 'penalty30'; }
  function renderDuelMine() {
    const seg = $('#duel-mine'); if (!seg) return;
    const cur = duelMinePenalty() ? 'penalty30' : 'end';
    $$('#duel-mine button[data-mine]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mine === cur)));
    const hint = $('#duel-mine-hint');
    if (hint) hint.textContent = cur === 'penalty30'
      ? 'Cada mina que pises suma 30 s, se marca sola y sigues jugando hasta completar tu mapa. Cuando terminéis los dos, gana el tiempo final más bajo.'
      : 'El duelo termina en cuanto uno de los dos pisa una mina o despeja el campo.';
  }
  function openMenu() {
    renderSoloLevels();
    updateDailyMenuRow();
    openOverlay('ov-menu');
    Sound.click();
  }

  /* ============================================================
     Tablero: pintura y medidas (llena la pantalla)
     ============================================================ */
  function layoutBoard() {
    const g = state.g; if (!g) return;
    const vp = $('#board-viewport'), board = $('#board');
    if (!vp || !board) return;
    const cs = getComputedStyle(vp);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const availW = Math.max(140, vp.clientWidth - padX);
    const availH = Math.max(140, vp.clientHeight - padY);
    const cols = g.cols, rows = g.rows;
    const gap = cols >= 18 ? 1 : (cols >= 14 ? 2 : 3);
    const fitW = Math.floor((availW - gap * (cols + 1)) / cols);
    const fitH = Math.floor((availH - gap * (rows + 1)) / rows);
    const cap = cols <= 10 ? 46 : 36;
    let cell = Math.min(fitW, fitH, cap);
    cell = Math.max(12, cell);
    board.style.setProperty('--cols', cols);
    board.style.setProperty('--cell', cell + 'px');
    board.style.setProperty('--gap', gap + 'px');
    state.layoutKey = cols + 'x' + cell;
  }
  function queueLayout() {
    if (state.resizeQueued) return;
    state.resizeQueued = true;
    requestAnimationFrame(() => { state.resizeQueued = false; layoutBoard(); });
  }

  function buildBoard() {
    const g = state.g; if (!g) return;
    resetEndDock();
    cancelPress();
    hideTapLoupe();
    const board = $('#board');
    board.innerHTML = '';
    board.className = 'board';
    const n = g.rows * g.cols;
    state.cellEls = new Array(n);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cell'; b.dataset.i = String(i);
      b.setAttribute('aria-label', 'Celda oculta');
      state.cellEls[i] = b; frag.appendChild(b);
    }
    board.appendChild(frag);
    state.layoutKey = null;
    for (let i = 0; i < n; i++) paintCell(i);
    layoutBoard();
    updateHud(false);
  }

  function paintCell(i) {
    const g = state.g, el = state.cellEls[i]; if (!el) return;
    el.classList.remove('just', 'pressing', 'nudge', 'pop', 'auto', 'exploded', 'mine-shown', 'wrong-flag');
    el.style.removeProperty('--d');
    if (g.revealed[i]) {
      const n = g.adj[i];
      el.className = 'cell revealed';
      el.dataset.n = n ? String(n) : '';
      el.textContent = n ? String(n) : '';
      el.setAttribute('aria-label', n ? 'Descubierta, ' + n : 'Descubierta, vacía');
    } else if (g.flagged[i]) {
      el.className = 'cell flagged';
      el.dataset.n = '';
      el.innerHTML = ICON.flag;
      el.setAttribute('aria-label', 'Bandera');
    } else {
      el.className = 'cell';
      el.dataset.n = '';
      el.textContent = '';
      el.setAttribute('aria-label', 'Celda oculta');
    }
  }

  function paintRevealed(cells, animate) {
    const g = state.g;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k], el = state.cellEls[c.idx]; if (!el) continue;
      const n = g.adj[c.idx];
      el.className = 'cell revealed' + (animate ? ' just' : '');
      el.dataset.n = n ? String(n) : '';
      el.textContent = n ? String(n) : '';
      el.setAttribute('aria-label', n ? 'Descubierta, ' + n : 'Descubierta, vacía');
      if (animate) el.style.setProperty('--d', (Math.min(c.depth || 0, 9) * 16) + 'ms');
      else el.style.removeProperty('--d');
    }
  }

  function nudgeCell(idx) {
    const el = state.cellEls[idx]; if (!el) return;
    retrigger(el, 'nudge');
    setTimeout(() => { if (el) el.classList.remove('nudge'); }, 320);
  }
  // En táctil, un toque pegado al borde o fuera de la casilla no dispara la casilla vecina:
  // se ignora con un aviso visual para que el jugador vuelva a pulsar en el centro.
  function touchTapNearEdge(el, x, y) {
    if (!el) return true;
    const r = el.getBoundingClientRect();
    const m = Math.max(2, Math.min(4, Math.round(r.width * 0.07)));
    return x < r.left + m || x > r.right - m || y < r.top + m || y > r.bottom - m;
  }

  /* ============================================================
     Modos de vista
     ============================================================ */
  function setAppMode(mode) {
    state.mode = mode;
    try { if (window.BMAccount && typeof window.BMAccount.onModeChange === 'function') window.BMAccount.onModeChange(); } catch (e) {}
    const app = $('#app'); if (app) app.dataset.mode = mode;
    const inGame = mode === 'solo' || mode === 'duel-race' || mode === 'daily';
    $('#view-game').hidden = !inGame;
    $('#view-duel-lobby').hidden = mode !== 'duel-lobby';
    $('#view-duel-wait').hidden = mode !== 'duel-wait';
    $('#view-daily').hidden = mode !== 'daily-hub';
    $('#duel-strip').hidden = mode !== 'duel-race';
    $('#btn-menu').hidden = mode === 'duel-race' || mode === 'daily';
    const exitBtn = $('#btn-hud-exit');
    exitBtn.hidden = mode !== 'duel-race' && mode !== 'daily';
    const exitLabel = mode === 'daily' ? 'Volver al reto diario' : 'Salir del duelo';
    exitBtn.title = exitLabel; exitBtn.setAttribute('aria-label', exitLabel);
    const fb = $('#face-btn'); if (fb) fb.disabled = (mode === 'duel-race' || mode === 'daily');
    if (mode === 'duel-lobby' || mode === 'duel-wait' || mode === 'daily-hub') resetEndDock();
    if (inGame) queueLayout();
  }

  function setThemeChoice(theme) {
    prefs.theme = theme; savePrefs(); applyTheme();
  }
  function syncSettingsUI() {
    $('#opt-sound').checked = !!prefs.sound;
    $('#opt-haptics').checked = !!prefs.haptics;
    $('#opt-noguess').checked = !!prefs.noGuess;
    $('#opt-loupe').checked = !!prefs.tapLoupe;
    $$('#theme-seg button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeChoice === prefs.theme)));
  }

  /* ============================================================
     Hojas modales (overlays)
     ============================================================ */
  const overlayStack = [];
  function openOverlay(id) {
    const ov = document.getElementById(id); if (!ov) return;
    ov.hidden = false;
    requestAnimationFrame(() => ov.classList.add('open'));
    document.documentElement.classList.add('is-locked');
    const i = overlayStack.indexOf(id);
    if (i >= 0) overlayStack.splice(i, 1);
    overlayStack.push(id);
  }
  function closeOverlay(id, instant) {
    const ov = document.getElementById(id); if (!ov) return;
    ov.classList.remove('open');
    const fin = () => { if (!ov.classList.contains('open')) ov.hidden = true; };
    if (instant) fin(); else setTimeout(fin, 260);
    const i = overlayStack.indexOf(id);
    if (i >= 0) overlayStack.splice(i, 1);
    if (id === 'ov-duel-result') duel.overlayOpen = false;
    if (!overlayStack.length) document.documentElement.classList.remove('is-locked');
  }

  function renderStats() {
    const body = $('#stats-body'); if (!body) return;
    body.innerHTML = '';
    E.LEVEL_ORDER.forEach((key) => {
      const lv = E.LEVELS[key], st = stats[key];
      const rate = st.played ? Math.round((100 * st.won) / st.played) : 0;
      const card = document.createElement('div');
      card.className = 'stat-card';
      card.innerHTML =
        '<div class="stat-card-head"><strong>' + lv.name + '</strong><span>' + lv.cols + '×' + lv.rows + ' · ' + lv.mines + ' minas</span></div>' +
        '<div class="stat-best"><b>' + (st.best == null ? '—' : fmtTime(st.best)) + '</b><span>mejor tiempo</span></div>' +
        '<div class="stat-grid">' +
        '<div><span>Partidas</span><b>' + st.played + '</b></div>' +
        '<div><span>Victorias</span><b>' + (st.played ? rate + '%' : '—') + '</b></div>' +
        '<div><span>Racha</span><b>' + st.streak + ' <small style="font:600 12px var(--font-ui);color:var(--ink-mute)">· máx ' + st.bestStreak + '</small></b></div>' +
        '</div>';
      body.appendChild(card);
    });
  }
  let resetArmed = false, resetTimer = null;
  function resetStatsButton() {
    const btn = $('#btn-reset-stats');
    resetArmed = false; clearTimeout(resetTimer);
    if (btn) btn.textContent = 'Borrar estadísticas';
  }

  function showSoloEnd(info) {
    const g = state.g; if (!g) return;
    const lv = E.LEVELS[g.level];
    const badge = $('#end-badge'), title = $('#end-title'), sub = $('#end-sub');
    badge.className = 'end-badge ' + (info.won ? 'win' : 'lose');
    badge.innerHTML = info.won ? endIcons.trophy : endIcons.mine;
    if (info.won) {
      title.textContent = '¡Campo despejado!';
      sub.textContent = lv.name + ' · ' + fmtTime(info.elapsed) +
        (info.record ? ' · ¡Nuevo récord!' : (info.best == null ? '' : ' · Mejor: ' + fmtTime(info.best)));
    } else {
      title.textContent = '¡BOOM!';
      sub.textContent = 'Una mina te paró en ' + lv.name + ' (' + fmtTime(info.elapsed) + ').';
    }
    setEndCompare(null);
    setEndHint(null);
    let actions = '';
    if (!info.won && state.review) actions += '<button type="button" id="end-primary" class="btn btn-primary" data-act="review">¿Qué falló?</button>';
    const againId = (!info.won && state.review) ? 'end-secondary' : 'end-primary';
    const againCls = (!info.won && state.review) ? 'btn btn-secondary' : 'btn btn-primary';
    actions += '<button type="button" id="' + againId + '" class="' + againCls + '" data-act="again">Jugar otra vez</button>';
    actions += '<button type="button" id="end-ghost" class="btn-ghost end-ghost" data-act="menu">Menú</button>';
    $('#end-actions').innerHTML = actions;
    showEndPane('result');
    openEndDock();
    queueLayout();
  }

  /* ============================================================
     Juego individual (solo)
     ============================================================ */
  function newSoloGame(level) {
    level = level || state.level;
    if (!E.LEVELS[level]) level = 'beginner';
    state.resultToken++;
    state.level = level; prefs.level = level; savePrefs();
    state.race = null;
    const g = E.createGame(level, { noGuess: prefs.noGuess });
    state.g = g;
    state.soloBase = 0; state.soloStart = null;
    delete savedGames[level]; saveGames();
    setFace('calm');
    setAppMode('solo');
    buildBoard();
    $('#timer').textContent = '00:00';
    maybeShowCoach();
  }

  function loadSoloLevel(level) {
    if (!E.LEVELS[level]) level = 'beginner';
    state.resultToken++;
    state.level = level; prefs.level = level; savePrefs();
    state.race = null;
    const saved = savedGames[level];
    const g2 = saved ? E.deserialize(saved) : null;
    if (g2) {
      state.g = g2;
      state.soloBase = g2.elapsed; state.soloStart = g2.status === 'playing' ? Date.now() : null;
      setFace('calm');
      setAppMode('solo');
      buildBoard();
      hideCoach(false);
      updateClock();
    } else {
      newSoloGame(level);
    }
  }

  function saveSoloGame() {
    if (state.mode !== 'solo' || !state.g) return;
    const g = state.g;
    if (g.status === 'playing') {
      if (state.soloStart != null) g.elapsed = Math.min(359999, state.soloBase + Math.floor((Date.now() - state.soloStart) / 1000));
      savedGames[state.level] = E.serialize(g); saveGames();
    } else if (g.status === 'ready' && g.flags > 0) {
      savedGames[state.level] = E.serialize(g); saveGames();
    } else if (savedGames[state.level]) {
      delete savedGames[state.level]; saveGames();
    }
  }

  function onFirstReveal() {
    hideCoach(true);
    if (state.mode === 'solo' && state.g.status === 'playing' && state.soloStart == null) {
      state.soloBase = state.g.elapsed | 0;
      state.soloStart = Date.now();
    }
    Sound.unlock();
  }

  function handleResult(res, ctx) {
    if (!res) return;
    const g = state.g; if (!g) return;
    ctx = ctx || {};
    // Reto diario: el reloj arranca con la primera acción del jugador.
    if (state.mode === 'daily' && g.status === 'playing' && state.soloStart == null &&
        (res.kind === 'flag' || res.kind === 'unflag' || res.kind === 'reveal' || res.kind === 'won' || res.kind === 'lost')) {
      state.soloBase = g.elapsed | 0;
      state.soloStart = Date.now();
    }
    switch (res.kind) {
      case 'flag':
      case 'unflag': {
        paintCell(res.idx);
        if (res.kind === 'flag') {
          const el = state.cellEls[res.idx]; if (el) el.classList.add('pop');
          Sound.flag(); buzz(12);
        } else { Sound.unflag(); buzz(8); }
        hideCoach(true);
        updateHud(true);
        if (state.mode === 'duel-race') saveDuelSession(); else if (state.mode === 'daily') saveDailyGame(); else saveSoloGame();
        break;
      }
      case 'blocked':
        nudgeCell(res.idx); Sound.nudge();
        break;
      case 'none':
        if (res.mismatch) { nudgeCell(res.idx); Sound.nudge(); }
        break;
      case 'reveal':
        if (ctx.wasReady) onFirstReveal();
        paintRevealed(res.cells, true);
        updateHud(true);
        Sound.reveal(res.cells.length);
        if (res.chord) Sound.chord();
        hideCoach(true);
        if (state.mode === 'duel-race') { saveDuelSession(); duelQueueProgress(); } else if (state.mode === 'daily') saveDailyGame(); else saveSoloGame();
        break;
      case 'won':
        if (ctx.wasReady) onFirstReveal();
        paintRevealed(res.cells, true);
        handleWin(res);
        break;
      case 'penalty': {
        const sec = Number(res.penalty) || 30;
        const cells = (res.cells && res.cells.length) ? res.cells : [{ idx: res.idx, depth: 0 }];
        cells.forEach((c) => {
          const el = state.cellEls[c.idx]; if (!el) return;
          paintCell(c.idx);
          el.classList.add('penalty-hit');
          setTimeout(() => { if (el) el.classList.remove('penalty-hit'); }, 560);
        });
        const r = duel.race;
        if (r) {
          r.penaltySec = Math.max(0, (Number(r.penaltySec) || 0) + sec);
          r.penaltyMs = r.penaltySec * 1000;
          r.penalties = (Number(r.penalties) || 0) + 1;
          updateClock();
        }
        updateHud(true);
        Sound.penalty(); buzz([30, 35, 70]);
        toast('¡BOOM! +' + sec + ' s · mina marcada, sigue jugando');
        hideCoach(true);
        if (state.mode === 'duel-race') { saveDuelSession(); duelQueueProgress(); }
        else if (state.mode === 'daily') saveDailyGame();
        else saveSoloGame();
        break;
      }
      case 'lost':
        handleLoss(res);
        break;
    }
  }

  function handleWin(res) {
    const g = state.g;
    const isDuel = state.mode === 'duel-race' && !!state.race;
    const autoDelayStep = res.autoFlagged.length > 40 ? 8 : 22;
    res.autoFlagged.forEach((idx, k) => {
      const el = state.cellEls[idx]; if (!el) return;
      el.className = 'cell flagged auto';
      el.innerHTML = ICON.flag;
      el.style.setProperty('--d', (Math.min(k, 600 / autoDelayStep) * autoDelayStep) + 'ms');
      el.setAttribute('aria-label', 'Bandera');
    });
    hideCoach(true);
    setFace('cool');
    if (isDuel) {
      Sound.win(); buzz([18, 40, 18, 40, 70]);
      updateHud(true);
      duelLocalFinish('won');
      return;
    }
    if (state.mode === 'daily') { finishDaily(true); return; }
    const elapsed = finalizeSoloTimer();
    g.elapsed = elapsed;
    updateHud(true);
    const st = stats[g.level];
    st.played++; st.won++; st.streak++;
    if (st.streak > st.bestStreak) st.bestStreak = st.streak;
    const record = (st.best == null || elapsed < st.best);
    if (record) st.best = elapsed;
    saveStats();
    delete savedGames[g.level]; saveGames();
    Sound.win(); buzz([18, 40, 18, 40, 70]); confetti(44);
    const token = ++state.resultToken;
    setTimeout(() => { if (state.resultToken === token && state.g === g) showSoloEnd({ won: true, record: record, elapsed: elapsed, best: st.best }); }, 520);
  }

  // Pinta el tablero final tras perder: mina explosionada, minas restantes y banderas incorrectas.
  function paintLossBoard(g, loss) {
    const ex = state.cellEls[loss.exploded];
    if (ex) { ex.className = 'cell exploded'; ex.innerHTML = ICON.mine; ex.style.removeProperty('--d'); ex.setAttribute('aria-label', 'Mina'); }
    const totalMines = loss.mines.length;
    const step = totalMines > 60 ? 10 : 38;
    loss.mines.forEach((idx, k) => {
      const el = state.cellEls[idx]; if (!el) return;
      el.className = 'cell mine-shown';
      el.innerHTML = ICON.mine;
      el.style.setProperty('--d', (60 + Math.min(k, 1400 / step) * step) + 'ms');
      el.setAttribute('aria-label', 'Mina');
    });
    loss.wrongFlags.forEach((idx, k) => {
      const el = state.cellEls[idx]; if (!el) return;
      el.className = 'cell wrong-flag';
      el.innerHTML = ICON.wrongFlag;
      el.style.setProperty('--d', (80 + Math.min(k, 12) * 40) + 'ms');
      el.setAttribute('aria-label', 'Bandera incorrecta');
    });
  }

  function handleLoss(res) {
    const g = state.g;
    const isDuel = state.mode === 'duel-race' && !!state.race;
    paintLossBoard(g, res);
    const board = $('#board');
    board.classList.remove('shake'); void board.offsetWidth; board.classList.add('shake');
    hideCoach(true);
    setFace('dead');
    if (isDuel) {
      Sound.lose(); buzz([45, 50, 95]);
      duelLocalFinish('lost');
      return;
    }
    if (state.mode === 'daily') { finishDaily(false); return; }
    const elapsed = finalizeSoloTimer();
    g.elapsed = elapsed;
    updateHud(true);
    const st = stats[g.level];
    st.played++; st.streak = 0; saveStats();
    delete savedGames[g.level]; saveGames();
    Sound.lose(); buzz([45, 50, 95]);
    const token = ++state.resultToken;
    setTimeout(() => { if (state.resultToken === token && state.g === g) showSoloEnd({ won: false, elapsed: elapsed, best: st.best }); }, 1250);
  }

  function canInteract() {
    const g = state.g; if (!g) return false;
    if (g.status === 'won' || g.status === 'lost') return false;
    if (state.mode === 'duel-race') {
      const r = state.race;
      if (!r || r.phase !== 'racing' || r.finishedLocal) return false;
    }
    return true;
  }

  function tapIndex(idx) {
    const g = state.g; if (!g || !canInteract()) return;
    if (idx < 0 || idx >= g.rows * g.cols) return;
    const wasReady = g.status === 'ready';
    Sound.unlock();
    // instantánea de la posición ANTES de la jugada (para poder revisar el fallo si se pierde)
    const snap = { revealed: g.revealed.slice(), flagged: g.flagged.slice() };
    const res = E.tapCell(g, idx, !!prefs.flagMode);
    if (res && res.kind === 'lost') captureReview(g, snap, res);
    handleResult(res, { wasReady: wasReady });
  }

  /* ============================================================
     Entrada táctil / ratón / teclado
     ============================================================ */
  const press = { active: false, idx: -1, pid: null, x: 0, y: 0, timer: null, fired: false, el: null, type: 'mouse' };
  let lastPointerType = 'mouse';
  // Evita el "clic fantasma": tras tocar una casilla, el navegador emite un click en esas coordenadas
  // que podría caer sobre un botón del overlay que se acaba de abrir (p. ej. "Revancha") y activarlo solo.
  const clickGuard = { armed: false, at: 0 };

  // Lupa táctil: al pulsar se amplía la zona alrededor del dedo; deslizando se elige la casilla y al soltar se juega.
  function hideTapLoupe() {
    const l = $('#tap-loupe'); if (!l) return;
    l.hidden = true;
    if (l.firstChild) l.textContent = '';
  }
  function cellIndexAtPoint(x, y) {
    const g = state.g, board = $('#board'); if (!g || !board) return -1;
    const r = board.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return -1;
    const cell = parseFloat(board.style.getPropertyValue('--cell')) || 24;
    const gap = parseFloat(board.style.getPropertyValue('--gap')) || 0;
    const pitch = cell + gap;
    let col = Math.round((x - (r.left + gap) - cell / 2) / pitch);
    let row = Math.round((y - (r.top + gap) - cell / 2) / pitch);
    col = Math.max(0, Math.min(g.cols - 1, col));
    row = Math.max(0, Math.min(g.rows - 1, row));
    return row * g.cols + col;
  }
  function renderTapLoupe(idx) {
    const loupe = $('#tap-loupe'); if (!loupe) return;
    const g = state.g; if (!g || idx < 0 || idx >= g.rows * g.cols) { hideTapLoupe(); return; }
    const cols = g.cols, rows = g.rows;
    const r = Math.floor(idx / cols), c = idx % cols;
    let html = '';
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) { html += '<div class="cell loupe-void"></div>'; continue; }
        const j = rr * cols + cc, src = state.cellEls[j], el = src ? src : null;
        const base = el ? (el.className || 'cell') : 'cell';
        const cls = base.replace(/\b(just|pressing|nudge|pop|auto)\b/g, '').replace(/\s+/g, ' ').trim() + (j === idx ? ' loupe-target' : '');
        const dn = el && el.dataset.n ? ' data-n="' + escapeHtml(el.dataset.n) + '"' : '';
        html += '<div class="' + escapeHtml(cls) + '"' + dn + '>' + (el ? el.innerHTML : '') + '</div>';
      }
    }
    loupe.innerHTML = html;
    loupe.hidden = false;
  }
  function positionTapLoupe(x, y) {
    const loupe = $('#tap-loupe'); if (!loupe || loupe.hidden) return;
    const lw = loupe.offsetWidth || 144, lh = loupe.offsetHeight || 144, off = 20, m = 8;
    let left = Math.max(m, Math.min(window.innerWidth - lw - m, x - lw / 2));
    let top = y - lh - off;
    if (top < m) top = Math.min(window.innerHeight - lh - m, y + off);
    top = Math.max(m, top);
    loupe.style.left = Math.round(left) + 'px';
    loupe.style.top = Math.round(top) + 'px';
  }
  function showTapLoupe(idx, x, y) {
    if (!prefs.tapLoupe) { hideTapLoupe(); return; }
    renderTapLoupe(idx);
    positionTapLoupe(x, y);
  }
  function armPressTimer() {
    clearTimeout(press.timer); press.timer = null;
    if (press.type !== 'touch' || prefs.flagMode || press.fired) return;
    press.timer = setTimeout(() => {
      if (!press.active || press.fired) return;
      const target = press.idx;
      press.timer = null; press.fired = true;
      if (press.el) press.el.classList.remove('pressing');
      hideTapLoupe();
      if (target < 0 || !canInteract()) { restoreFace(); return; }
      const res = E.toggleFlag(state.g, target);
      handleResult(res, {});
      restoreFace();
      press.active = false; press.idx = -1; press.pid = null; press.el = null;
    }, LONG_PRESS_MS);
  }
  function setPressTarget(idx, x, y) {
    if (idx === press.idx) { if (idx >= 0) positionTapLoupe(x, y); return; }
    if (press.el) press.el.classList.remove('pressing');
    clearTimeout(press.timer); press.timer = null;
    press.idx = idx;
    const el = idx >= 0 ? state.cellEls[idx] : null;
    press.el = el;
    if (!el) { hideTapLoupe(); return; }
    const hidden = !state.g.revealed[idx];
    if (hidden) el.classList.add('pressing');
    showTapLoupe(idx, x, y);
    if (hidden) { setFace('nervous'); armPressTimer(); } else { restoreFace(); }
  }
  function cancelPress() {
    if (!press.active) return;
    clearTimeout(press.timer);
    if (press.el) press.el.classList.remove('pressing');
    hideTapLoupe();
    press.active = false; press.idx = -1; press.pid = null; press.timer = null; press.el = null; press.fired = false;
    restoreFace();
  }
  function onPointerDown(e) {
    lastPointerType = e.pointerType || 'mouse';
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = e.target && e.target.closest ? e.target.closest('.cell') : null;
    if (!el) return;
    if (!canInteract()) return;
    if (press.active) cancelPress();
    const g = state.g, idx = Number(el.dataset.i);
    press.active = true; press.idx = idx; press.pid = e.pointerId;
    press.x = e.clientX; press.y = e.clientY; press.fired = false; press.el = el; press.timer = null;
    press.type = e.pointerType || 'mouse';
    const hidden = !g.revealed[idx];
    if (press.type === 'touch') {
      showTapLoupe(idx, e.clientX, e.clientY);
      if (hidden) el.classList.add('pressing');
    }
    if (!hidden) return;
    setFace('nervous');
    // Pulsación larga = bandera (solo en modo revelar; en modo bandera el toque ya marca)
    if (!prefs.flagMode && press.type !== 'mouse') armPressTimer();
  }
  function onPointerMove(e) {
    if (!press.active || e.pointerId !== press.pid) return;
    if (press.type === 'touch') {
      if (press.fired) return;
      const idx = cellIndexAtPoint(e.clientX, e.clientY);
      if (idx !== press.idx) setPressTarget(idx, e.clientX, e.clientY);
      else if (idx >= 0) positionTapLoupe(e.clientX, e.clientY);
      return;
    }
    if (Math.abs(e.clientX - press.x) > 12 || Math.abs(e.clientY - press.y) > 12) cancelPress();
  }
  function onPointerUp(e) {
    if (!press.active || e.pointerId !== press.pid) return;
    const isTouch = (e.pointerType || press.type) === 'touch';
    const fired = press.fired;
    let idx = press.idx, el = press.el;
    clearTimeout(press.timer);
    hideTapLoupe();
    if (press.el) press.el.classList.remove('pressing');
    if (!fired && isTouch && typeof e.clientX === 'number') {
      idx = cellIndexAtPoint(e.clientX, e.clientY);
      el = idx >= 0 ? state.cellEls[idx] : null;
    }
    press.active = false; press.idx = -1; press.pid = null; press.timer = null; press.el = null;
    clickGuard.armed = true; clickGuard.at = performance.now();
    if (!fired && idx >= 0) {
      if (isTouch && touchTapNearEdge(el, e.clientX, e.clientY)) {
        nudgeCell(idx); Sound.nudge(); buzz(8);
      } else tapIndex(idx);
    }
    restoreFace();
  }
  function onPointerCancel(e) {
    if (press.active && (e.pointerId === press.pid || e.pointerId === undefined)) cancelPress();
  }
  function onContextMenu(e) {
    const el = e.target && e.target.closest ? e.target.closest('.cell') : null;
    e.preventDefault();
    if (lastPointerType !== 'mouse' || !el || !canInteract()) return;
    const idx = Number(el.dataset.i), g = state.g;
    if (g.revealed[idx]) return;
    const res = E.toggleFlag(g, idx);
    handleResult(res, {});
  }
  function onBoardClick(e) {
    // Solo teclado (Enter/Espacio): los clics de puntero ya se gestionan en pointerup.
    if (e.detail !== 0) return;
    const el = e.target && e.target.closest ? e.target.closest('.cell') : null;
    if (!el || !canInteract()) return;
    tapIndex(Number(el.dataset.i));
  }

  /* ============================================================
     DUELO 1v1 — online (salas sobre MQTT/WSS, sin servidor propio)
     El anfitrión es la autoridad: guarda la sala y publica el estado
     retenido en el broker; el invitado envía eventos y escucha el estado.
     ============================================================ */
  // Brokers públicos MQTT 5 sobre WebSocket cifrado, por orden de preferencia.
  // Al conectar se comprueba que el broker guarda mensajes retenidos; si no, se pasa al siguiente.
  const CLOUD_BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
  const CLOUD_NS = 'buscaminas/v1/r/';
  const CLOUD_RETAIN_TTL = 6 * 3600;        // segundos que el broker conserva el estado retenido
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const HOST_BEAT_MS = 2000;                // latido del anfitrión (estado retenido)
  const GUEST_BEAT_MS = 1800;               // ping del invitado (presencia + reloj)
  const GUEST_STALE_MS = 6500;              // invitado sin ping → "sin conexión"
  const HOST_GONE_NOTE_MS = 6500;           // anfitrión callado → aviso
  const HOST_GONE_CLOSE_MS = 30000;         // anfitrión callado demasiado → sala cerrada

  const stTopic = (code) => CLOUD_NS + code + '/state';
  const evTopic = (code) => CLOUD_NS + code + '/ev';

  async function waitFor(pred, timeout, step) {
    const t0 = Date.now(); step = step || 50;
    while (Date.now() - t0 < timeout) {
      if (pred()) return true;
      await sleep(step);
    }
    return !!pred();
  }
  function randId() {
    let s = '';
    while (s.length < 24) s += Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, '0');
    return s.slice(0, 24);
  }
  function netErr(msg) {
    const e = new Error(msg || 'No se puede conectar con el servidor.'); e.network = true; return e;
  }

  /* ---------- conexión MQTT (con cambio de broker si hiciera falta) ---------- */
  const cloud = { client: null, connecting: null, queue: [], handlers: new Map(), wild: new Set(), broker: null, brokerAt: 0 };

  // Conecta a un broker concreto; con test=true comprueba que los mensajes retenidos funcionan de verdad.
  // Tiempos separados: conexión (hasta 9,5 s si el broker tarda) y autodiagnóstico (3,5 s tras conectar).
  function cloudTryBroker(url, test) {
    return new Promise((resolve, reject) => {
      const m = window.mqtt;
      let client = null, settled = false, connTimer = null, probeTimer = null, onProbe = null;
      const probeTopicName = 'buscaminas/v1/t/' + randId();
      const finish = (err) => {
        if (settled) return; settled = true;
        if (connTimer) clearTimeout(connTimer);
        if (probeTimer) clearTimeout(probeTimer);
        if (onProbe && client) { try { client.removeListener('message', onProbe); } catch (e) {} }
        if (err) { try { if (client) client.end(true); } catch (e) {} reject(err); }
        else resolve(client);
      };
      connTimer = setTimeout(() => finish(netErr()), 9500);
      try {
        client = m.connect(url, {
          clientId: 'bm_' + randId().slice(0, 18),
          clean: true, protocolVersion: 5, keepalive: 25, reconnectPeriod: 1400, connectTimeout: 8500, resubscribe: false,
        });
      } catch (e) { finish(netErr()); return; }
      client.on('error', () => { if (!settled) finish(netErr()); });
      client.on('connect', () => {
        if (settled) return;
        if (connTimer) { clearTimeout(connTimer); connTimer = null; }
        if (!test) { finish(); return; }
        // Autodiagnóstico: publica un retenido efímero y comprueba que el broker lo entrega al suscribirse.
        onProbe = (topic) => { if (topic === probeTopicName) finish(); };
        client.on('message', onProbe);
        probeTimer = setTimeout(() => finish(netErr()), 3500);
        try {
          client.publish(probeTopicName, 'ok', { qos: 1, retain: true, properties: { messageExpiryInterval: 60 } });
          client.subscribe(probeTopicName, { qos: 1 });
        } catch (e) {}
      });
    });
  }

  function cloudConnect() {
    if (cloud.client && cloud.client.connected) return Promise.resolve(cloud.client);
    if (cloud.connecting) return cloud.connecting;
    cloud.connecting = (async () => {
      try {
        const m = window.mqtt;
        if (!m || typeof m.connect !== 'function') throw new Error('No se pudo cargar el módulo del duelo online.');
        let client = null, usedUrl = null;
        const now = Date.now();
        // 1) Si hace poco elegimos un broker sano, conéctate directamente.
        if (cloud.broker && now - cloud.brokerAt < 4 * 60 * 1000) {
          try { client = await cloudTryBroker(cloud.broker, false); usedUrl = cloud.broker; } catch (e) { client = null; }
        }
        // 2) Si no, prueba los brokers en orden con autodiagnóstico de retenidos.
        if (!client) {
          for (const url of CLOUD_BROKERS) {
            try {
              client = await cloudTryBroker(url, true);
              usedUrl = url; cloud.broker = url; cloud.brokerAt = Date.now();
              break;
            } catch (e) { client = null; }
          }
        }
        if (!client) throw netErr();
        cloud.client = client;
        cloud.broker = usedUrl; cloud.brokerAt = Date.now();
        client.on('message', (topic, payload) => { if (cloud.client === client) cloudDispatch(topic, payload); });
        client.on('close', () => { if (cloud.client === client) onCloudDown(); });
        client.on('offline', () => { if (cloud.client === client) onCloudDown(); });
        client.on('error', () => {});
        client.on('connect', () => {
          // Solo se dispara en reconexiones automáticas (la conexión inicial ya ocurrió antes de llegar aquí).
          if (cloud.client !== client) return;
          cloudResubscribe(); cloudFlushQueue(); onCloudBack();
        });
        cloudResubscribe();
        cloudFlushQueue();
        return client;
      } finally {
        cloud.connecting = null;
      }
    })();
    return cloud.connecting;
  }

  // Un reintento rápido si la primera conexión al broker falla (Wi-Fi/red inestable).
  async function cloudConnectRetry() {
    try { return await cloudConnect(); }
    catch (e) {
      cloudClose();
      await sleep(350);
      return await cloudConnect();
    }
  }

  function cloudResubscribe() {
    const c = cloud.client; if (!c || !c.connected) return;
    cloud.handlers.forEach((_set, topic) => { try { c.subscribe(topic, { qos: 1 }); } catch (e) {} });
  }
  function topicMatches(filter, topic) {
    const f = filter.split('/'), t = topic.split('/');
    for (let i = 0; i < f.length; i++) {
      if (f[i] === '#') return true;
      if (i >= t.length) return false;
      if (f[i] !== '+' && f[i] !== t[i]) return false;
    }
    return f.length === t.length;
  }
  function cloudDispatch(topic, payload) {
    let text = '';
    try { text = payload ? payload.toString('utf8') : ''; } catch (e) { return; }
    if (!text) {
      // Mensaje retenido borrado (payload vacío): solo interesa a los grupos (suscripciones con comodines).
      if (!cloud.wild.size) return;
      cloud.wild.forEach((filter) => {
        if (!topicMatches(filter, topic)) return;
        const wset = cloud.handlers.get(filter); if (!wset || !wset.size) return;
        Array.from(wset).forEach((fn) => { try { fn(null, topic); } catch (e) {} });
      });
      return;
    }
    let msg; try { msg = JSON.parse(text); } catch (e) { return; }
    const set = cloud.handlers.get(topic);
    if (set && set.size) Array.from(set).forEach((fn) => { try { fn(msg, topic); } catch (e) {} });
    if (cloud.wild.size) {
      cloud.wild.forEach((filter) => {
        if (!topicMatches(filter, topic)) return;
        const wset = cloud.handlers.get(filter); if (!wset || !wset.size) return;
        Array.from(wset).forEach((fn) => { try { fn(msg, topic); } catch (e) {} });
      });
    }
  }
  function cloudSubscribe(topic, fn) {
    let set = cloud.handlers.get(topic);
    const isNew = !set;
    if (!set) { set = new Set(); cloud.handlers.set(topic, set); }
    set.add(fn);
    if (isNew && topic.indexOf('+') >= 0) cloud.wild.add(topic);
    const c = cloud.client;
    if (isNew && c && c.connected) { try { c.subscribe(topic, { qos: 1 }); } catch (e) {} }
  }
  function cloudUnsubscribe(topic, fn) {
    const set = cloud.handlers.get(topic); if (!set) return;
    if (fn) set.delete(fn); else set.clear();
    if (!set.size) {
      cloud.handlers.delete(topic);
      cloud.wild.delete(topic);
      const c = cloud.client;
      if (c && c.connected) { try { c.unsubscribe(topic); } catch (e) {} }
    }
  }
  function cloudQueue(entry) {
    if (entry.opts.retain) cloud.queue = cloud.queue.filter((q) => !(q.topic === entry.topic && q.opts.retain));
    cloud.queue.push(entry);
    if (cloud.queue.length > 60) cloud.queue.splice(0, cloud.queue.length - 60);
  }
  function cloudFlushQueue() {
    const c = cloud.client; if (!c || !c.connected || !cloud.queue.length) return;
    const q = cloud.queue; cloud.queue = [];
    q.forEach((e) => { try { c.publish(e.topic, e.payload, e.opts); } catch (err) {} });
  }
  function cloudPublish(topic, obj, opts) {
    opts = opts || {};
    const retain = !!opts.retain, qos = opts.qos == null ? 0 : opts.qos;
    const payload = obj == null ? '' : JSON.stringify(obj);
    const entry = { topic: topic, payload: payload, opts: { qos: qos, retain: retain } };
    const c = cloud.client;
    if (c && c.connected) {
      return new Promise((resolve) => {
        let done = false;
        const fin = (ok) => { if (done) return; done = true; if (!ok) cloudQueue(entry); resolve(ok); };
        const pubOpts = { qos: qos, retain: retain };
        if (retain && qos > 0) pubOpts.properties = { messageExpiryInterval: opts.expiry || CLOUD_RETAIN_TTL };
        try { c.publish(topic, payload, pubOpts, (err) => fin(!err)); } catch (e) { fin(false); }
        setTimeout(() => fin(true), 1200);
      });
    }
    cloudQueue(entry);
    return Promise.resolve(false);
  }
  function cloudClose() {
    const c = cloud.client;
    cloud.client = null; cloud.connecting = null; cloud.queue = []; cloud.handlers.clear(); cloud.wild.clear();
    if (c) { try { c.end(!!c.connected ? false : true); } catch (e) {} }
  }
  function onCloudDown() {
    duel.offline = true;
    if (duel.code && state.mode === 'duel-race') setRaceNote('Sin conexión… reintentando');
    if (daily.group) { daily.connected = false; if (state.mode === 'daily-hub') renderDailyHub(); }
  }
  function onCloudBack() {
    duel.offline = false;
    if (duel.code && duel.room) {
      if (state.mode === 'duel-race') setRaceNote(null);
      if (duel.role === 'host') hostPublish(); else guestPing();
      return;
    }
    if (daily.group && cloud.handlers.size) {
      daily.connected = true;
      if (state.mode === 'daily-hub') { publishMemberRecord(); renderDailyHub(); }
    }
  }

  /* ---------- modelo de sala (anfitrión) ---------- */
  function newProgress() { return { revealed: 0, alive: true, finished: false, result: null, time: null, penalty: 0, finishedAt: 0 }; }
  function cleanName(v, fallback) {
    const s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
    return s || fallback;
  }
  function makeCode() {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    return c;
  }
  function totalSafeOf(room) { return room.board.rows * room.board.cols - room.board.mines; }
  function resetRound(room) {
    room.progress = { host: newProgress(), guest: newProgress() };
    room.winner = null; room.reason = null; room.rematchRequest = false;
  }
  function bumpHost() { const room = duel.hostRoom; if (room) { room.rev++; room.updatedAt = Date.now(); } }

  function publicRoom(room) {
    const now = Date.now();
    if (room.status === 'countdown' && now >= room.startAt) { room.status = 'racing'; room.rev++; room.updatedAt = now; }
    return {
      code: room.code, level: room.level, round: room.round, rev: room.rev,
      status: room.status, startAt: room.startAt, now: now,
      host: { name: room.host.name, connected: true },
      guest: room.guest ? { id: room.guest.id, name: room.guest.name, connected: now - room.guest.seen < GUEST_STALE_MS } : null,
      progress: room.progress, winner: room.winner, reason: room.reason, minePenalty: !!room.minePenalty,
      rematchRequest: room.rematchRequest, totalSafe: totalSafeOf(room), board: room.board,
    };
  }

  function hostPublish() {
    const room = duel.hostRoom; if (!room) return null;
    const pub = publicRoom(room);
    duel.room = pub; duel.rev = pub.rev;
    cloudPublish(stTopic(room.code), pub, { retain: true, qos: 1 });
    return pub;
  }
  // Publica el estado y lo aplica en local (anfitrión).
  function hostCommit() {
    const room = duel.hostRoom; if (!room) return null;
    const pub = hostPublish();
    duel.guestOnline = pub.guest ? pub.guest.connected : null;
    applyRoom(pub);
    return pub;
  }

  function startHostTimer() { stopHostTimer(); duel.hostTimer = setInterval(hostTick, HOST_BEAT_MS); }
  function stopHostTimer() { if (duel.hostTimer) { clearInterval(duel.hostTimer); duel.hostTimer = null; } }
  function hostTick() {
    const room = duel.hostRoom;
    if (!room || duel.role !== 'host') { stopHostTimer(); return; }
    const before = room.status;
    const pub = hostPublish();
    if (!pub) return;
    const online = pub.guest ? pub.guest.connected : null;
    if (pub.status !== before || online !== duel.guestOnline) { duel.guestOnline = online; applyRoom(pub); }
  }

  async function hostPickCode() {
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = makeCode();
      let taken = false;
      const ok = await probeTopic(stTopic(code), (msg) => { if (msg && msg.code === code) taken = true; }, 450 + attempt * 60);
      if (ok && !taken) return code;
    }
    return makeCode();
  }

  async function hostCreateRoom(name) {
    const level = E.LEVELS[prefs.duelLevel] ? prefs.duelLevel : 'beginner';
    await cloudConnectRetry();
    const code = await hostPickCode();
    if (!cloud.client || !cloud.client.connected) throw netErr();
    const minePenalty = duelMinePenalty();
    const board = E.createRaceBoard(level, { noGuess: prefs.noGuess, hideOpening: duelOpeningMode() === 'covered', forgiving: minePenalty });
    const now = Date.now();
    const room = {
      code: code, level: level, board: board, round: 1, rev: 1,
      status: 'lobby', startAt: 0, createdAt: now, updatedAt: now,
      host: { id: randId(), name: name },
      guest: null,
      progress: { host: newProgress(), guest: newProgress() },
      winner: null, reason: null, rematchRequest: false, minePenalty: minePenalty,
    };
    stopDuelTimers(); clearDuelFields();
    prefs.name = name; savePrefs();
    duel.code = code; duel.playerId = room.host.id; duel.role = 'host'; duel.name = name;
    duel.hostRoom = room; duel.guestOnline = null;
    cloudSubscribe(evTopic(code), onGuestEvent);
    const pub = hostPublish();
    startHostTimer();
    enterDuelWait(pub);
  }

  function onGuestEvent(msg) {
    const room = duel.hostRoom;
    if (!room || duel.role !== 'host' || !msg || typeof msg !== 'object' || msg.from !== 'guest') return;
    const now = Date.now(), type = msg.type;
    if (type === 'ping') {
      if (room.guest && msg.pid === room.guest.id) {
        room.guest.seen = now;
        if (duel.guestOnline !== true) { duel.guestOnline = true; hostCommit(); }
        cloudPublish(evTopic(room.code), { type: 'pong', from: 'host', to: msg.pid, t0: msg.t0, t1: Date.now() }, { qos: 0 });
      }
      return;
    }
    if (type === 'join') {
      const pid = String(msg.pid || ''); if (!pid || pid === room.host.id) return;
      const name = cleanName(msg.name, 'Jugador 2');
      if (room.guest && room.guest.id === pid) {
        // reintento de entrada (se perdió el estado): responde con el estado actual
        room.guest.seen = now; room.guest.name = name;
        if (duel.guestOnline !== true) { duel.guestOnline = true; hostCommit(); } else hostPublish();
        return;
      }
      if (room.guest) {
        cloudPublish(evTopic(room.code), { type: 'join-error', from: 'host', to: pid, code: 'full', message: 'La sala ya está completa.' }, { qos: 1 });
        return;
      }
      if (room.status !== 'lobby') {
        cloudPublish(evTopic(room.code), { type: 'join-error', from: 'host', to: pid, code: 'started', message: 'La partida ya ha empezado.' }, { qos: 1 });
        return;
      }
      room.guest = { id: pid, name: name, seen: now };
      bumpHost();
      duel.guestOnline = true;
      hostCommit();
      return;
    }
    if (!room.guest || msg.pid !== room.guest.id) return;
    room.guest.seen = now;
    if (duel.guestOnline !== true) { duel.guestOnline = true; hostCommit(); }
    switch (type) {
      case 'progress': {
        if (room.status !== 'countdown' && room.status !== 'racing') return;
        const pr = room.progress.guest; if (pr.finished) return;
        let val = Number(msg.revealed); if (!isFinite(val)) return;
        val = Math.max(0, Math.min(totalSafeOf(room), Math.floor(val)));
        if (val > pr.revealed) { pr.revealed = val; bumpHost(); hostCommit(); }
        return;
      }
      case 'finish': hostApplyFinish('guest', msg); return;
      case 'rematch-request': {
        if (room.status !== 'finished' || room.rematchRequest) return;
        room.rematchRequest = true; bumpHost(); hostCommit();
        return;
      }
      case 'leave': {
        room.guest = null; resetRound(room); room.status = 'lobby'; room.startAt = 0;
        bumpHost(); duel.guestOnline = null; hostCommit();
        return;
      }
    }
  }

  function penaltyWinner(room) {
    const hp = room.progress.host, gp = room.progress.guest;
    const ht = Number(hp.time) || 0, gt = Number(gp.time) || 0;
    if (ht < gt) return 'host';
    if (gt < ht) return 'guest';
    return (Number(hp.finishedAt) || 0) <= (Number(gp.finishedAt) || 0) ? 'host' : 'guest';
  }

  function hostApplyFinish(role, body) {
    const room = duel.hostRoom; if (!room) return;
    // Si ya ha terminado, reenvía el estado (puede ser un reintento del invitado).
    if (room.status === 'finished') { hostCommit(); return; }
    if (room.status !== 'racing' && room.status !== 'countdown') return;
    const pr = room.progress[role];
    if (pr.finished) { hostCommit(); return; }
    // Un fin antes de la salida no es válido: cuenta como derrota (defensivo).
    const result = room.status === 'countdown' ? 'lost' : (body && body.result === 'won' ? 'won' : 'lost');
    const total = totalSafeOf(room);
    let t = Number(body && body.time); t = isFinite(t) ? Math.floor(t) : 0;
    let rev = Number(body && body.revealed); if (!isFinite(rev)) rev = pr.revealed;
    let pen = Number(body && body.penalty); pen = isFinite(pen) ? Math.max(0, Math.floor(pen)) : 0;
    pr.finished = true; pr.result = result;
    pr.time = Math.max(0, Math.min(359999, t));
    pr.revealed = Math.max(pr.revealed, Math.max(0, Math.min(total, Math.floor(rev))));
    pr.penalty = result === 'won' ? Math.min(359999, pen) : 0;
    pr.finishedAt = Date.now();
    pr.alive = result !== 'lost';
    const other = otherRole(role), otherPr = room.progress[other];
    if (result === 'lost') {
      room.winner = room.guest ? other : null;
      room.reason = room.minePenalty ? 'left' : 'mine';
      room.status = 'finished';
    } else if (room.minePenalty) {
      if (otherPr && otherPr.finished && otherPr.result === 'won') {
        room.winner = penaltyWinner(room);
        room.reason = 'time';
        room.status = 'finished';
      } else {
        // Con minas con penitencia, el duelo sigue hasta que terminen los dos.
        bumpHost();
        hostCommit();
        return;
      }
    } else {
      room.winner = role;
      room.reason = 'cleared';
      room.status = 'finished';
    }
    bumpHost();
    hostCommit();
  }

  function startDuel() {
    const btn = $('#btn-start'); if (btn.disabled) return;
    const room = duel.hostRoom;
    if (duel.role !== 'host' || !room) return;
    if (!room.guest || room.status !== 'lobby') { hostPublish(); return; }
    btn.disabled = true;
    resetRound(room);
    room.status = 'countdown';
    room.startAt = Date.now() + 3800;
    bumpHost();
    hostCommit();
  }

  /* ---------- invitado ---------- */
  function startGuestTimer() { stopGuestTimer(); duel.guestTimer = setInterval(guestTick, GUEST_BEAT_MS); }
  function stopGuestTimer() { if (duel.guestTimer) { clearInterval(duel.guestTimer); duel.guestTimer = null; } }
  function guestPing() {
    const c = cloud.client;
    if (!duel.code || duel.role !== 'guest' || !c || !c.connected) return;
    cloudPublish(evTopic(duel.code), { type: 'ping', from: 'guest', pid: duel.playerId, t0: Date.now() }, { qos: 0 });
  }
  function guestTick() {
    if (!duel.code || duel.role !== 'guest') { stopGuestTimer(); return; }
    const c = cloud.client;
    if (!c || !c.connected) {
      duel.offline = true;
      if (state.mode === 'duel-race') setRaceNote('Sin conexión… reintentando');
      return;
    }
    duel.offline = false;
    guestPing();
    const silent = Date.now() - duel.lastHostAt;
    if (silent > HOST_GONE_CLOSE_MS) { handleRoomGone('La sala se ha cerrado.'); return; }
    if (silent > HOST_GONE_NOTE_MS) {
      duel.hostOffline = true;
      if (state.mode === 'duel-race') setRaceNote('Sin conexión con el anfitrión…');
      else if (state.mode === 'duel-wait') { const s = $('#room-status'); if (s) { s.classList.add('waiting'); s.textContent = 'Sin conexión con el anfitrión…'; } }
    }
  }
  function onHostState(st) {
    if (!duel.code || duel.role !== 'guest' || !st || typeof st !== 'object' || st.code !== duel.code) return;
    duel.lastHostAt = Date.now();
    duel.hostOffline = false;
    if (!st.guest || st.guest.id !== duel.playerId) { handleRoomGone('Ya no perteneces a esta sala.'); return; }
    if (!duel.hasOffset) applyServerTime(st.now);
    applyRoom(st);
  }
  function onHostEvent(m) {
    if (!duel.code || duel.role !== 'guest' || !m || typeof m !== 'object' || m.from !== 'host') return;
    if (m.type === 'pong' && m.to === duel.playerId) {
      const t2 = Date.now(), t0 = Number(m.t0), t1 = Number(m.t1);
      if (!isFinite(t0) || !isFinite(t1)) return;
      const rtt = Math.max(0, Math.min(5000, t2 - t0));
      const sample = t1 + rtt / 2 - t2;
      if (!duel.hasOffset) { duel.offset = sample; duel.hasOffset = true; }
      else duel.offset = duel.offset * 0.7 + sample * 0.3;
      return;
    }
    if (m.type === 'closed') { handleRoomGone('La sala se ha cerrado.'); return; }
  }

  async function guestJoinRoom(code, name) {
    await cloudConnectRetry();
    const pid = randId();
    const sTopic = stTopic(code), eTopic = evTopic(code);
    let lastState = null, failed = null;
    const onState = (msg) => { if (msg && msg.code === code) lastState = msg; };
    const onEv = (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'join-error' && msg.to === pid) failed = new Error(msg.message || 'No se pudo entrar en la sala.');
    };
    cloudSubscribe(sTopic, onState);
    cloudSubscribe(eTopic, onEv);
    try {
      await waitFor(() => !!lastState || !!failed, 1700);
      if (failed) throw failed;
      if (!lastState) throw new Error('No existe ninguna sala con ese código.');
      if (lastState.status !== 'lobby') throw new Error('La partida ya ha empezado.');
      if (lastState.guest) throw new Error('La sala ya está completa.');
      const joinMsg = { type: 'join', from: 'guest', pid: pid, name: name };
      cloudPublish(eTopic, joinMsg, { qos: 1 });
      const t0 = Date.now(); let resends = 0;
      while (!(lastState && lastState.guest && lastState.guest.id === pid)) {
        if (failed) throw failed;
        const waited = Date.now() - t0;
        if (waited > 6500) throw new Error('La sala no responde. Puede que se haya cerrado.');
        if ((resends === 0 && waited > 1200) || (resends === 1 && waited > 2800) || (resends === 2 && waited > 4600)) { resends++; cloudPublish(eTopic, joinMsg, { qos: 1 }); }
        await sleep(50);
      }
    } catch (e) {
      cloudUnsubscribe(sTopic, onState);
      cloudUnsubscribe(eTopic, onEv);
      if (!cloud.handlers.size) cloudClose();
      throw e;
    }
    // Dentro de la sala: cambiamos los manejadores temporales por los definitivos.
    clearDuelFields();
    prefs.name = name; savePrefs();
    duel.code = code; duel.playerId = pid; duel.role = 'guest'; duel.name = name;
    duel.room = lastState; duel.rev = lastState.rev; duel.lastHostAt = Date.now();
    cloudSubscribe(sTopic, onHostState);
    cloudSubscribe(eTopic, onHostEvent);
    cloudUnsubscribe(sTopic, onState);
    cloudUnsubscribe(eTopic, onEv);
    startGuestTimer();
    if (!duel.hasOffset) applyServerTime(lastState.now);
    cleanInviteUrl();
    applyRoom(lastState);
    guestPing();
  }

  // Quita ?sala=... de la barra de direcciones tras entrar (así recargar no vuelve al formulario de invitación).
  function cleanInviteUrl() {
    try {
      const u = new URL(location.href);
      if (!u.searchParams.has('sala') && !u.searchParams.has('code')) return;
      u.searchParams.delete('sala'); u.searchParams.delete('code');
      history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    } catch (e) {}
  }

  /* ---------- conexión / sala: acciones comunes ---------- */
  function applyServerTime(now) {
    if (typeof now !== 'number' || !isFinite(now)) return;
    const sample = now - Date.now();
    if (!duel.hasOffset) { duel.offset = sample; duel.hasOffset = true; }
    else duel.offset = duel.offset * 0.55 + sample * 0.45;
  }

  function saveDuelSession() {
    if (!duel.code || !duel.playerId || duel.role !== 'guest') { clearDuelSession(); return; }
    const data = { code: duel.code, playerId: duel.playerId, role: duel.role, name: duel.name, round: duel.race ? duel.race.round : null, penalty: duel.race ? (Number(duel.race.penaltySec) || 0) : 0, saved: null };
    if (duel.race && state.g && state.g.status === 'playing') {
      try { data.saved = E.serialize(state.g); } catch (e) { data.saved = null; }
    }
    try { sessionStorage.setItem(SS_DUEL, JSON.stringify(data)); } catch (e) {}
  }
  function readDuelSession() {
    try { const raw = sessionStorage.getItem(SS_DUEL); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function clearDuelSession() { try { sessionStorage.removeItem(SS_DUEL); } catch (e) {} }
  function readDuelSaved(code, round, playerId) {
    const s = readDuelSession();
    if (s && s.code === code && s.round === round && s.playerId === playerId && s.saved) return s.saved;
    return null;
  }

  function stopDuelTimers() {
    stopHostTimer(); stopGuestTimer();
    if (duel.progressTimer) { clearTimeout(duel.progressTimer); duel.progressTimer = null; }
    if (duel.finishTimer) { clearInterval(duel.finishTimer); duel.finishTimer = null; }
    duel.pendingRevealed = -1; duel.lastSentRevealed = -1; duel.finishTries = 0;
  }
  function clearDuelFields() {
    stopCountdown();
    duel.code = null; duel.playerId = null; duel.role = null; duel.name = 'Jugador';
    duel.hostRoom = null; duel.room = null; duel.rev = 0;
    duel.race = null; state.race = null;
    duel.offline = false; duel.hostOffline = false; duel.guestOnline = null; duel.lastHostAt = 0;
    duel.lastFinishedRound = 0; duel.hasOffset = false; duel.offset = 0;
  }

  function duelName() {
    const el = $('#duel-name');
    const v = (el && el.value ? el.value : '').trim().replace(/\s+/g, ' ').slice(0, 16);
    return v || 'Jugador';
  }

  function showDuelLobby(prefillCode, note) {
    stopDuelTimers();
    stopCountdown();
    if (duel.overlayOpen) { closeOverlay('ov-duel-result', true); duel.overlayOpen = false; }
    duel.race = null; state.race = null;
    setAppMode('duel-lobby');
    renderDuelLevels();
    renderDuelOpening();
    renderDuelMine();
    const nameEl = $('#duel-name'); if (nameEl) nameEl.value = prefs.name || 'Jugador';
    const err = $('#join-error'); if (err) err.hidden = true;
    const codeEl = $('#join-code');
    const noteEl = $('#lobby-note');
    if (prefillCode) {
      codeEl.value = prefillCode;
      noteEl.innerHTML = 'Te han invitado a la sala <strong>' + escapeHtml(prefillCode) + '</strong>. Escribe tu nombre y pulsa <strong>Unirse</strong>.';
      noteEl.hidden = false;
    } else if (note) {
      noteEl.textContent = note; noteEl.hidden = false;
      codeEl.value = '';
    } else {
      noteEl.hidden = true;
      codeEl.value = '';
    }
  }

  function openDuelLobby() {
    saveSoloGame();
    showDuelLobby();
  }

  async function createRoom() {
    const btn = $('#btn-create'); if (btn.disabled) return;
    const name = duelName();
    btn.disabled = true; busy(btn, 'Creando sala…');
    const err = $('#join-error'); if (err) err.hidden = true;
    try {
      await hostCreateRoom(name);
    } catch (e) {
      const msg = (e && e.message) || 'No se pudo crear la sala.';
      if (err) { err.textContent = msg; err.hidden = false; } else toast(msg);
    } finally {
      btn.disabled = false; busy(btn, null);
    }
  }

  async function joinRoom() {
    const btn = $('#btn-join'); if (btn.disabled) return;
    const codeEl = $('#join-code'), err = $('#join-error');
    const code = (codeEl.value || '').trim().toUpperCase();
    err.hidden = true;
    if (!/^[A-Z]{4}$/.test(code)) {
      err.textContent = 'El código tiene 4 letras.'; err.hidden = false; shakeEl(codeEl); codeEl.focus(); return;
    }
    const name = duelName();
    btn.disabled = true; busy(btn, 'Entrando…');
    try {
      await guestJoinRoom(code, name);
    } catch (e) {
      err.textContent = (e && e.message) || 'No se pudo entrar en la sala.'; err.hidden = false; shakeEl(codeEl);
    } finally {
      btn.disabled = false; busy(btn, null);
    }
  }

  function renderWaitRoom(room) {
    const codeEl = $('#room-code');
    if (codeEl.dataset.code !== room.code) {
      codeEl.dataset.code = room.code;
      codeEl.innerHTML = room.code.split('').map((ch, i) => '<span style="--d:' + (i * 70) + 'ms">' + ch + '</span>').join('');
    }
    const lv = E.LEVELS[room.level];
    $('#room-level-chip').textContent = lv.name + ' · ' + lv.mines + ' minas' + (room.board && room.board.hideOpening ? ' · Tapado' : '') + (room.minePenalty ? ' · +30 s' : '');
    const basePath = location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
    const joinUrl = location.origin + basePath + '?sala=' + room.code;
    $('#room-link').textContent = joinUrl.replace(/^https?:\/\//, '');
    $('#btn-copy-link').dataset.url = joinUrl;
    const qr = $('#room-qr');
    const qrCard = qr.closest('.qr-card');
    if (qr.dataset.url !== joinUrl) {
      qr.dataset.url = joinUrl;
      let src = '';
      try {
        if (typeof window.qrcode === 'function') {
          const q = window.qrcode(0, 'M');
          q.addData(joinUrl); q.make();
          src = q.createDataURL(6, 2);
        }
      } catch (e) { src = ''; }
      if (src) {
        qr.onload = () => { qrCard.hidden = false; };
        qr.onerror = () => { qrCard.hidden = true; };
        qr.src = src;
      } else {
        qrCard.hidden = true;
      }
    }
  }

  function updateDuelWaitFromRoom(room) {
    if (room.status !== 'lobby') return;
    const host = room.host, guest = room.guest, meHost = duel.role === 'host';
    $('#wp-host-name').textContent = host.name;
    $('#wp-host-role').textContent = 'Anfitrión' + (host.connected === false ? ' · sin conexión' : '');
    const ht = $('#wp-host-tag');
    ht.textContent = meHost ? 'Tú' : 'Listo'; ht.className = 'player-tag ' + (meHost ? 'you' : 'ready');
    const gEl = $('#wp-guest'), gt = $('#wp-guest-tag');
    if (guest) {
      gEl.classList.remove('player-waiting');
      $('#wp-guest-name').textContent = guest.name;
      $('#wp-guest-role').textContent = 'Invitado' + (guest.connected === false ? ' · sin conexión' : '');
      gt.textContent = meHost ? 'Listo' : 'Tú'; gt.className = 'player-tag ' + (meHost ? 'ready' : 'you');
    } else {
      gEl.classList.add('player-waiting');
      $('#wp-guest-name').textContent = 'Esperando rival…';
      $('#wp-guest-role').textContent = 'Comparte el código o el QR';
      gt.textContent = '—'; gt.className = 'player-tag';
    }
    const startBtn = $('#btn-start'), status = $('#room-status');
    if (meHost) {
      startBtn.hidden = false;
      startBtn.disabled = !guest;
      status.classList.remove('waiting');
      status.textContent = guest ? (guest.connected === false ? 'Tu rival está entrando…' : 'Todo listo. Cuando quieras.') : 'Comparte el código con tu rival.';
    } else {
      startBtn.hidden = true;
      status.classList.add('waiting');
      status.textContent = 'Esperando a que ' + host.name + ' empiece la partida';
    }
  }

  function enterDuelWait(room) {
    stopCountdown();
    if (duel.overlayOpen) { closeOverlay('ov-duel-result', true); duel.overlayOpen = false; }
    duel.race = null; state.race = null;
    setAppMode('duel-wait');
    setFace('calm');
    renderWaitRoom(room);
    updateDuelWaitFromRoom(room);
    saveDuelSession();
  }

  function applyRoom(room) {
    if (!duel.code || !room || room.code !== duel.code) return;
    duel.room = room; duel.rev = room.rev;
    duel.offline = false;
    if (room.status === 'finished' && duel.finishTimer) { clearInterval(duel.finishTimer); duel.finishTimer = null; }
    if (state.mode === 'duel-race') setRaceNote(null);
    if (room.status === 'finished' && duel.lastFinishedRound !== room.round) {
      duel.lastFinishedRound = room.round;
      const iWon = room.winner === duel.role;
      const local = duel.race && duel.race.round === room.round && duel.race.finishedLocal;
      if (!local) {
        if (iWon) { Sound.win(); buzz([18, 40, 18, 40, 70]); confetti(40); }
        else { Sound.nudge(); buzz([35, 40, 35]); }
      }
    }
    if (room.status === 'lobby') {
      if (state.mode !== 'duel-wait' || duel.race) enterDuelWait(room);
      else { renderWaitRoom(room); updateDuelWaitFromRoom(room); }
      return;
    }
    if (room.status === 'countdown' || room.status === 'racing') {
      if (duel.overlayOpen) { closeOverlay('ov-duel-result', true); duel.overlayOpen = false; }
      const r = duel.race;
      if (!r || r.round !== room.round) beginDuelRace(room);
      else syncRaceFromRoom(room);
      return;
    }
    if (room.status === 'finished') {
      if (!(duel.race && duel.race.round === room.round)) ensureFinishedRaceView(room);
      else syncRaceFromRoom(room);
      renderDuelDock(room);
    }
  }

  function handleRoomGone(msg) {
    stopDuelTimers();
    clearDuelFields();
    if (duel.overlayOpen) { closeOverlay('ov-duel-result', true); duel.overlayOpen = false; }
    clearDuelSession();
    cloudClose();
    showDuelLobby(null, msg || 'La sala ya no está disponible.');
  }

  /* ---------- carrera ---------- */
  function pctOf(revealed, total) {
    if (!total) return 0;
    return Math.round(100 * Math.max(0, Math.min(1, revealed / total)));
  }
  function updateDuelStrip(room, myRev, rvRev) {
    if (!room) return;
    const me = duel.role, rival = otherRole(me);
    const r = duel.race;
    const base = r ? r.baseCount : 0;
    const mp = room.progress[me] || { revealed: 0 };
    const rp = room.progress[rival] || { revealed: 0 };
    const myVal = Math.max(base, myRev == null ? mp.revealed : myRev);
    const rvVal = Math.max(base, rvRev == null ? rp.revealed : rvRev);
    const meLane = $('#lane-me'), rvLane = $('#lane-rival');
    meLane.className = 'lane lane-me role-' + me;
    rvLane.className = 'lane lane-rival role-' + rival;
    $('#lane-me-name').textContent = 'Tú';
    const rvSpan = $('#lane-rival-name');
    rvSpan.textContent = (rival === 'host' ? room.host.name : (room.guest ? room.guest.name : 'Rival'));
    const rvWho = room[rival];
    if (rvWho && rvWho.connected === false) {
      const off = document.createElement('span'); off.className = 'offline'; off.textContent = 'sin conexión';
      rvSpan.appendChild(off);
    }
    const myP = pctOf(myVal, room.totalSafe), rvP = pctOf(rvVal, room.totalSafe);
    $('#lane-me-pct').textContent = myP + '%';
    $('#lane-rival-pct').textContent = rvP + '%';
    $('#lane-me-bar').style.width = myP > 0 ? 'max(' + myP + '%, 6px)' : '0%';
    $('#lane-rival-bar').style.width = rvP > 0 ? 'max(' + rvP + '%, 6px)' : '0%';
  }

  function stopCountdownTimerOnly() {
    if (duel.countdownTimer) { clearInterval(duel.countdownTimer); duel.countdownTimer = null; }
  }
  function stopCountdown() {
    stopCountdownTimerOnly();
    const cd = $('#countdown'); if (cd) cd.hidden = true;
    duel.lastCount = null;
  }
  function startCountdownUI() {
    const cd = $('#countdown'); cd.hidden = false;
    duel.lastCount = null;
    stopCountdownTimerOnly();
    updateCountdownUI();
    duel.countdownTimer = setInterval(updateCountdownUI, 60);
  }
  function updateCountdownUI() {
    const r = duel.race; if (!r) { stopCountdown(); return; }
    const remain = r.startAt - serverNow();
    if (remain <= 0) {
      if (r.phase === 'countdown') {
        r.phase = 'racing';
        stopCountdown();
        Sound.go(); buzz(28);
        updateClock();
      }
      return;
    }
    const count = Math.min(3, Math.max(1, Math.ceil(remain / 1000)));
    if (duel.lastCount !== count) {
      duel.lastCount = count;
      const numEl = $('#countdown-num'), subEl = $('#countdown-sub');
      numEl.textContent = String(count);
      numEl.classList.remove('go', 'pop'); void numEl.offsetWidth; numEl.classList.add('pop');
      subEl.textContent = count === 3
        ? (r.hiddenOpening ? 'Mismo campo · tablero tapado' : 'Mismo campo para los dos')
        : (count === 2
          ? (r.minePenalty ? 'Mina +30 s · sigue jugando' : (r.hiddenOpening ? 'Tu primer toque abre la zona segura' : 'Sin adivinar · gana quien lo despeje antes'))
          : '¡Prepárate!');
      Sound.tick(); buzz(12);
    }
  }

  function beginDuelRace(room) {
    stopCountdown();
    if (duel.overlayOpen) { closeOverlay('ov-duel-result', true); duel.overlayOpen = false; }
    const myPr = room.progress && room.progress[duel.role];
    const waitDone = room.status !== 'finished' && !!room.minePenalty && !!(myPr && myPr.finished && myPr.result === 'won');
    let g = null, openingCells = null;
    if (!waitDone) {
      const saved = readDuelSaved(room.code, room.round, duel.playerId);
      if (saved) {
        const cand = E.deserialize(saved);
        if (cand && cand.level === room.level) g = cand;
      }
    }
    if (!g) {
      const started = E.startBoard(room.level, room.board);
      if (!started) { toast('No se pudo cargar el tablero del duelo.'); return; }
      g = started.game; openingCells = started.cells;
    }
    const sess = readDuelSession();
    const savedPen = (sess && sess.code === room.code && sess.playerId === duel.playerId && sess.round === room.round)
      ? Math.max(0, Math.floor(Number(sess.penalty) || 0)) : 0;
    const pen0 = waitDone ? Math.max(0, Math.floor(Number(myPr.penalty) || 0)) : savedPen;
    const baseCount = g.revealedCount;
    state.g = g;
    state.level = room.level;
    state.resultToken++;
    duel.race = {
      round: room.round, startAt: room.startAt, phase: waitDone ? 'done' : 'wait', finishedLocal: !!waitDone,
      totalSafe: room.totalSafe, baseCount: baseCount, openingCells: openingCells,
      frozenAt: waitDone ? (Number(myPr.finishedAt) || serverNow()) : null,
      penaltySec: pen0, penaltyMs: pen0 * 1000,
      finalTime: waitDone ? Math.max(0, Math.min(359999, Number(myPr.time) || 0)) : null,
      hiddenOpening: !!(room.board && room.board.hideOpening),
      minePenalty: !!room.minePenalty,
    };
    state.race = duel.race;
    setAppMode('duel-race');
    setFace('calm');
    hideCoach(false);
    buildBoard();
    if (openingCells) paintRevealed(openingCells, true);
    saveDuelSession();
    syncRaceFromRoom(room);
  }

  function ensureFinishedRaceView(room) {
    const started = E.startBoard(room.level, room.board);
    if (!started) return;
    state.g = started.game;
    state.level = room.level;
    state.resultToken++;
    duel.race = { round: room.round, startAt: room.startAt, phase: 'done', finishedLocal: false, totalSafe: room.totalSafe, baseCount: started.cells.length, openingCells: null, frozenAt: serverNow(), hiddenOpening: !!(room.board && room.board.hideOpening), minePenalty: !!(room.minePenalty || (room.board && room.board.forgiving)), penaltySec: 0, penaltyMs: 0, finalTime: null };
    state.race = duel.race;
    setAppMode('duel-race');
    setFace('calm');
    hideCoach(false);
    buildBoard();
    paintRevealed(started.cells, false);
    updateDuelStrip(room, null, null);
  }

  function syncRaceFromRoom(room) {
    const r = duel.race; if (!r || r.round !== room.round) return;
    r.startAt = room.startAt;
    r.minePenalty = !!(room.minePenalty || (room.board && room.board.forgiving));
    updateDuelStrip(room, null, null);
    if (room.status === 'finished') {
      r.phase = 'done';
      if (r.frozenAt == null) r.frozenAt = serverNow();
      stopCountdown();
      setRaceNote(null);
      updateClock();
      return;
    }
    if (r.finishedLocal) {
      if (r.minePenalty) {
        const rival = otherRole(duel.role);
        const rn = rival === 'host' ? room.host.name : (room.guest ? room.guest.name : 'tu rival');
        const ft = r.finalTime != null ? r.finalTime : duelElapsed();
        setRaceNote('¡Has terminado en ' + fmtTime(ft) + '! Esperando a ' + rn + '…');
        updateClock();
      }
      return;
    }
    const now = serverNow();
    if (now < r.startAt - 5) {
      if (r.phase !== 'countdown') { r.phase = 'countdown'; startCountdownUI(); }
    } else if (r.phase !== 'racing') {
      r.phase = 'racing';
      stopCountdown();
      Sound.go(); buzz(28);
      updateClock();
    }
    if (room.minePenalty && r.phase === 'racing') {
      const rival = otherRole(duel.role);
      const rp = room.progress && room.progress[rival];
      if (rp && rp.finished && rp.result === 'won') {
        const rn = rival === 'host' ? room.host.name : (room.guest ? room.guest.name : 'tu rival');
        setRaceNote(rn + ' ha terminado en ' + fmtTime(rp.time || 0) + ' · completa tu mapa');
      }
    }
  }

  // Mi barra se mueve al instante; el avance se envía con un pequeño agrupado.
  function duelQueueProgress() {
    const r = duel.race;
    if (!r || state.mode !== 'duel-race' || r.phase === 'done' || r.finishedLocal) return;
    const g = state.g;
    duel.pendingRevealed = g.revealedCount;
    if (duel.room) updateDuelStrip(duel.room, g.revealedCount, null);
    if (duel.progressTimer) return;
    duel.progressTimer = setTimeout(() => {
      duel.progressTimer = null;
      const val = duel.pendingRevealed;
      if (val == null || val === duel.lastSentRevealed || !duel.code || !duel.playerId) return;
      duel.lastSentRevealed = val;
      if (duel.role === 'host') {
        const room = duel.hostRoom;
        if (!room || (room.status !== 'countdown' && room.status !== 'racing')) return;
        const pr = room.progress.host; if (pr.finished) return;
        const clamped = Math.max(0, Math.min(totalSafeOf(room), val));
        if (clamped > pr.revealed) { pr.revealed = clamped; bumpHost(); hostCommit(); }
      } else if (duel.role === 'guest') {
        cloudPublish(evTopic(duel.code), { type: 'progress', from: 'guest', pid: duel.playerId, revealed: val }, { qos: 0 });
      }
    }, 180);
  }

  function duelLocalFinish(result) {
    const r = duel.race; if (!r || r.finishedLocal) return;
    r.finishedLocal = true; r.phase = 'done';
    if (duel.progressTimer) { clearTimeout(duel.progressTimer); duel.progressTimer = null; duel.pendingRevealed = -1; }
    const g = state.g;
    const time = Math.min(359999, duelElapsed());
    r.finalTime = time;
    const penalty = Math.max(0, Math.round(Number(r.penaltySec) || 0));
    const payload = { result: result, time: time, revealed: g.revealedCount, penalty: penalty };
    saveDuelSession();
    if (result === 'won' && r.minePenalty) setRaceNote('¡Has terminado en ' + fmtTime(time) + '! Esperando a tu rival…');
    if (duel.role === 'host') { hostApplyFinish('host', payload); return; }
    if (duel.role !== 'guest' || !duel.code || !duel.playerId) return;
    const code = duel.code, pid = duel.playerId, round = r.round;
    const sendFinish = () => cloudPublish(evTopic(code), { type: 'finish', from: 'guest', pid: pid, result: payload.result, time: payload.time, revealed: payload.revealed, penalty: payload.penalty }, { qos: 1 });
    sendFinish();
    if (duel.finishTimer) clearInterval(duel.finishTimer);
    duel.finishTries = 0;
    duel.finishTimer = setInterval(() => {
      if (!duel.code || duel.code !== code || !duel.race || duel.race.round !== round) { clearInterval(duel.finishTimer); duel.finishTimer = null; return; }
      if (duel.room && duel.room.round === round) {
        if (duel.room.status === 'finished') { clearInterval(duel.finishTimer); duel.finishTimer = null; return; }
        const mePr = duel.room.progress && duel.room.progress.guest;
        if (mePr && mePr.finished) { clearInterval(duel.finishTimer); duel.finishTimer = null; return; }
      }
      duel.finishTries++;
      if (duel.finishTries === 2) setRaceNote('No se pudo enviar el resultado. Reintentando…');
      sendFinish();
    }, 1700);
  }

  // Fin del duelo: panel inferior (no tapa el tablero) con comparación, revancha y revisión.
  function renderDuelDock(room) {
    if (!room || room.status !== 'finished' || room.code !== duel.code) return;
    const strip = $('#duel-strip'); if (strip) strip.hidden = true;   // el panel de resultado ocupa su lugar
    const me = duel.role, rival = otherRole(me);
    const nameOf = (role) => role === 'host' ? room.host.name : (room.guest ? room.guest.name : 'Rival');
    const iWon = room.winner === me;
    const pMe = room.progress[me] || {}, pRv = room.progress[rival] || {};
    const penaltyMode = !!room.minePenalty;
    const sig = [duel.role, room.round, iWon ? 1 : 0, room.reason, room.rematchRequest ? 1 : 0,
      pMe.result, pMe.time, pMe.pct, pMe.penalty, pRv.result, pRv.time, pRv.pct, pRv.penalty,
      penaltyMode ? 1 : 0, state.review ? 1 : 0, endUi.view].join('|');
    if (endUi.open && sig === endUi.sig) return;
    endUi.sig = sig;
    const badge = $('#end-badge'), title = $('#end-title'), sub = $('#end-sub');
    badge.className = 'end-badge ' + (iWon ? 'win' : 'lose');
    badge.innerHTML = iWon ? endIcons.trophy : endIcons.mine;
    if (iWon) {
      title.textContent = '¡Ganaste!';
      if (penaltyMode && room.reason === 'time') {
        sub.textContent = 'Tu tiempo final fue ' + fmtTime(pMe.time || 0) + ' frente a ' + fmtTime(pRv.time || 0) + ' de ' + nameOf(rival) + '.';
      } else if (room.reason === 'left') {
        sub.textContent = nameOf(rival) + ' abandonó el duelo.';
      } else if (room.reason === 'mine') {
        sub.textContent = nameOf(rival) + ' pisó una mina. El campo era tuyo.';
      } else {
        sub.textContent = 'Has despejado el mismo campo antes que ' + nameOf(rival) + '.';
      }
    } else {
      title.textContent = '¡Ganó ' + nameOf(rival) + '!';
      if (penaltyMode && room.reason === 'time') {
        sub.textContent = nameOf(rival) + ' terminó en ' + fmtTime(pRv.time || 0) + ' frente a ' + fmtTime(pMe.time || 0) + '.';
      } else if (room.reason === 'left') {
        sub.textContent = 'Abandonaste el duelo antes de terminar.';
      } else if (room.reason === 'mine') {
        sub.textContent = 'Una mina te ha frenado. Mira dónde falló.';
      } else {
        sub.textContent = nameOf(rival) + ' ha despejado el campo antes.';
      }
    }
    // comparación compacta de los dos jugadores
    const baseFloor = (duel.race && duel.race.round === room.round) ? duel.race.baseCount : 0;
    setEndCompare([[me, pMe, iWon], [rival, pRv, !iWon]].map(([role, pr, isWin]) => {
      const pct = pctOf(Math.max(baseFloor, pr.revealed || 0), room.totalSafe);
      const meta = pr.result === 'won'
        ? '<b>' + fmtTime(pr.time || 0) + '</b><span>campo despejado' + (pr.penalty ? ' · +' + pr.penalty + ' s' : '') + '</span>'
        : pr.result === 'lost'
          ? '<b>' + pct + '%</b><span>' + (room.reason === 'left' ? 'abandonó' : 'pisó una mina') + '</span>'
          : '<b>' + pct + '%</b><span>despejado</span>';
      return '<div class="dres-row role-' + role + (isWin ? ' is-winner' : '') + '">' +
        '<i class="dot ' + (role === 'host' ? 'dot-host' : 'dot-guest') + '"></i>' +
        '<div class="dres-who"><strong>' + escapeHtml(nameOf(role)) + '</strong><span>' + (role === me ? 'Tú' : 'Rival') + '</span></div>' +
        '<div class="dres-meta">' + meta + '</div></div>';
    }).join(''));
    // pista de revancha
    let hint = '';
    if (duel.role === 'host') { if (room.rematchRequest) hint = 'A ' + nameOf('guest') + ' le apetece la revancha.'; }
    else if (room.rematchRequest) hint = 'Esperando a que ' + nameOf('host') + ' inicie la revancha…';
    setEndHint(hint);
    // acciones
    let actions = '';
    if (duel.role === 'host') {
      actions += '<button type="button" id="end-primary" class="btn btn-primary" data-act="rematch">Revancha</button>';
    } else if (room.rematchRequest) {
      actions += '<button type="button" id="end-primary" class="btn btn-primary" data-act="request" disabled>Revancha pedida</button>';
    } else {
      actions += '<button type="button" id="end-primary" class="btn btn-primary" data-act="request">Pedir revancha</button>';
    }
    if (!iWon && state.review) actions += '<button type="button" id="end-secondary" class="btn btn-secondary" data-act="review">¿Qué falló?</button>';
    actions += '<button type="button" id="end-ghost" class="btn-ghost end-ghost" data-act="leave">Salir</button>';
    $('#end-actions').innerHTML = actions;
    if (endUi.view === 'review' && endUi.open) { renderReviewPane(); return; }
    showEndPane('result');
    openEndDock();
    queueLayout();
  }

  function requestRematch() {
    if (duel.role !== 'guest' || !duel.code) return;
    const btn = $('#end-primary'); if (btn && btn.disabled) return;
    const hostName = duel.room && duel.room.host ? duel.room.host.name : 'tu rival';
    if (btn) { btn.disabled = true; btn.textContent = 'Revancha pedida'; }
    const rvBtn = $('#rev-secondary'); if (rvBtn && rvBtn.dataset.act === 'request') { rvBtn.disabled = true; rvBtn.textContent = 'Revancha pedida'; }
    setEndHint('Esperando a que ' + hostName + ' inicie la revancha…');
    cloudPublish(evTopic(duel.code), { type: 'rematch-request', from: 'guest', pid: duel.playerId }, { qos: 1 });
  }
  function hostRematch() {
    if (duel.role !== 'host' || !duel.room) return;
    const btn = $('#end-primary'); if (btn && btn.disabled) return;
    const rvBtn = $('#rev-secondary'); if (rvBtn && rvBtn.disabled) return;
    const room = duel.hostRoom;
    if (!room) return;
    if (!room.guest) { toast('Tu rival ya no está en la sala.'); return; }
    if (btn) btn.disabled = true;
    if (rvBtn) rvBtn.disabled = true;
    try {
      const forgiving = !!(room.minePenalty || (room.board && room.board.forgiving));
      const board = E.createRaceBoard(room.level, { noGuess: prefs.noGuess, hideOpening: !!(room.board && room.board.hideOpening), forgiving: forgiving });
      room.board = board; room.minePenalty = forgiving; room.round++; resetRound(room);
      room.status = 'countdown'; room.startAt = Date.now() + 3800;
      bumpHost();
      duel.race = null; state.race = null;
      resetEndDock();
      hostCommit();
    } catch (e) {
      toast('No se pudo iniciar la revancha.');
      if (btn) btn.disabled = false;
      if (rvBtn) rvBtn.disabled = false;
    }
  }

  async function leaveRoom() {
    const code = duel.code, role = duel.role, p = duel.playerId;
    const wasRace = state.mode === 'duel-race';
    stopDuelTimers();
    clearDuelFields();
    if (duel.overlayOpen) { closeOverlay('ov-duel-result', true); duel.overlayOpen = false; }
    clearDuelSession();
    cloud.handlers.clear();
    if (code && role === 'host') {
      const evP = cloudPublish(evTopic(code), { type: 'closed', from: 'host' }, { qos: 1 });
      const stP = cloudPublish(stTopic(code), null, { retain: true, qos: 1 });
      await Promise.race([Promise.allSettled([evP, stP]), sleep(450)]);
    } else if (code && role === 'guest' && p) {
      const evP = cloudPublish(evTopic(code), { type: 'leave', from: 'guest', pid: p }, { qos: 1 });
      await Promise.race([evP, sleep(450)]);
    }
    cloudClose();
    return wasRace;
  }

  function exitRace() {
    const r = duel.race;
    const active = !!(r && duel.room && duel.room.status !== 'finished' && !r.finishedLocal);
    if (active) {
      let ok = false;
      try { ok = window.confirm('Si sales ahora pierdes el duelo. ¿Salir igualmente?'); } catch (e) { ok = true; }
      if (!ok) return;
    }
    const finish = active && duel.code && duel.playerId
      ? { result: 'lost', time: Math.min(359999, duelElapsed()), revealed: state.g ? state.g.revealedCount : 0, penalty: duel.race ? Math.max(0, Math.round(Number(duel.race.penaltySec) || 0)) : 0 }
      : null;
    const role = duel.role, code = duel.code, pid = duel.playerId;
    if (finish && role === 'host') hostApplyFinish('host', finish);
    else if (finish && role === 'guest' && code) cloudPublish(evTopic(code), { type: 'finish', from: 'guest', pid: pid, result: 'lost', time: finish.time, revealed: finish.revealed, penalty: finish.penalty }, { qos: 1 });
    leaveRoom().then(() => showDuelLobby(null, active ? 'Has salido del duelo.' : null));
  }

  // Solo el invitado puede reanudar: el anfitrión guarda la sala en memoria.
  async function tryResumeDuel() {
    const s = readDuelSession();
    if (!s || !s.code || !s.playerId) return false;
    if (s.role !== 'guest') { clearDuelSession(); return false; }
    const sTopic = stTopic(s.code);
    let lastState = null;
    const probe = (st) => { if (st && st.code === s.code) lastState = st; };
    try {
      await cloudConnectRetry();
      cloudSubscribe(sTopic, probe);
      await waitFor(() => !!lastState, 1800);
      cloudUnsubscribe(sTopic, probe);
      if (!lastState || !lastState.guest || lastState.guest.id !== s.playerId) { cloudClose(); clearDuelSession(); return false; }
      clearDuelFields();
      duel.code = s.code; duel.playerId = s.playerId; duel.role = 'guest'; duel.name = s.name || 'Jugador';
      duel.room = lastState; duel.rev = lastState.rev; duel.lastHostAt = Date.now();
      cloudSubscribe(sTopic, onHostState);
      cloudSubscribe(evTopic(s.code), onHostEvent);
      startGuestTimer();
      if (!duel.hasOffset) applyServerTime(lastState.now);
      applyRoom(lastState);
      guestPing();
      return true;
    } catch (e) {
      cloudUnsubscribe(sTopic, probe);
      cloudClose(); clearDuelSession();
      return false;
    }
  }

  function goSolo() {
    leaveRoom().catch(() => {});
    setAppMode('solo');
    loadSoloLevel(state.level);
  }

  /* ============================================================
     RETO DIARIO + GRUPO DE AMIGOS (asíncrono, sobre MQTT)
     - Cada día (hora de Madrid) hay un tablero determinista para todos.
     - Cada jugador tiene un intento puntuable al día; su resultado queda en
       su historial local y, si está en un grupo, se publica como mensaje
       retenido en su propio tema (cada uno escribe solo lo suyo: sin choques).
     ============================================================ */
  const G_NS = 'buscaminas/v1/g/';
  const GROUP_MEMBER_TTL = 90 * 24 * 3600;   // el broker guarda la ficha de miembro 90 días
  const GROUP_RESULT_TTL = 35 * 24 * 3600;   // y cada resultado 35 días (estadísticas de 30)
  const GROUP_STATS_DAYS = 30;

  function normalizeLevel(k) { return E.LEVELS[k] ? k : E.DAILY_LEVEL; }
  function groupLevelChoice() { return E.LEVELS[prefs.groupLevel] ? prefs.groupLevel : E.DAILY_LEVEL; }
  function resultLevel(r) { return r && E.LEVELS[r.level] ? r.level : E.DAILY_LEVEL; }

  const blankDailyStore = () => ({ v: 1, history: {}, state: null });
  let dailyStore = loadJSON(LS_DAILY, null);
  if (!dailyStore || typeof dailyStore !== 'object') dailyStore = blankDailyStore();
  if (!dailyStore.history || typeof dailyStore.history !== 'object') dailyStore.history = {};
  function loadSavedGroup() {
    const sg = loadJSON(LS_GROUP, null);
    if (!sg || typeof sg !== 'object' || !/^[A-Z]{4}$/.test(sg.code || '') || !sg.pid) return null;
    return { code: sg.code, pid: String(sg.pid), name: cleanName(sg.name, 'Jugador'), joinedAt: Number(sg.joinedAt) || 0, seenAt: Number(sg.seenAt) || 0, level: normalizeLevel(sg.level) };
  }
  let savedGroup = loadSavedGroup();

  const daily = {
    day: null,            // día que se está mostrando en el hub
    hubTimer: null,       // reloj del hub: cuenta atrás + reintento de conexión
    group: savedGroup ? { code: savedGroup.code, pid: savedGroup.pid, name: savedGroup.name || 'Jugador', joinedAt: savedGroup.joinedAt || 0, level: savedGroup.level } : null,
    connected: false,
    syncing: false,
    lastTry: 0,
    subscribedCode: null,
    members: new Map(),   // pid -> { pid, name, joinedAt }
    results: new Map(),   // `${day}|${pid}` -> resultado
    renderQueued: false,
    inviteCode: null, lastResult: null,
    leavingArmed: false, leavingTimer: null,
  };

  function saveDailyStore() {
    const keys = Object.keys(dailyStore.history).sort();
    if (keys.length > 90) { for (const k of keys.slice(0, keys.length - 90)) delete dailyStore.history[k]; }
    saveJSON(LS_DAILY, dailyStore);
    notifyAccountDataChanged();
  }
  function dailyDayKey(d) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d || new Date());
    } catch (e) {
      const x = d || new Date();
      return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
    }
  }
  function madridWallNow() {
    try { return new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid' })); }
    catch (e) { return new Date(); }
  }
  function msToNextDaily() {
    const m = madridWallNow();
    const next = new Date(m.getFullYear(), m.getMonth(), m.getDate() + 1, 0, 0, 0, 0);
    return Math.max(0, next.getTime() - m.getTime());
  }
  function fmtCountdown(ms) {
    let s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function dailyDateLabel(dayKey) {
    try {
      const p = String(dayKey).split('-').map(Number);
      const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12));
      const s = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d).replace(',', '');
      return 'Hoy, ' + s;
    } catch (e) { return 'Hoy'; }
  }
  // Dificultad del reto diario: la del grupo si estás en uno; si no, Intermedio.
  function dailyLevelKey() { return daily.group ? normalizeLevel(daily.group.level) : E.DAILY_LEVEL; }
  function dailyResultFor(day) {
    const r = dailyStore.history[day] || null;
    if (!r) return null;
    return resultLevel(r) === dailyLevelKey() ? r : null;
  }
  function dailyInProgress(day) {
    const st = dailyStore.state;
    if (!st || st.day !== day || !st.game) return null;
    const stLevel = normalizeLevel(st.level || (st.game && st.game.level));
    return stLevel === dailyLevelKey() ? st.game : null;
  }

  // ---------- estado local del intento diario ----------
  function saveDailyGame() {
    if (state.mode !== 'daily' || !state.g) return;
    const g = state.g;
    if (g.status !== 'playing') return;
    if (state.soloStart != null) g.elapsed = Math.min(359999, state.soloBase + Math.floor((Date.now() - state.soloStart) / 1000));
    dailyStore.state = { day: dailyDayKey(), level: normalizeLevel(g.level), game: E.serialize(g) };
    saveDailyStore();
  }
  function pauseDailyTimer() {
    if (state.mode !== 'daily' || !state.g) return;
    if (state.soloStart != null) {
      state.soloBase += Math.floor((Date.now() - state.soloStart) / 1000);
      state.soloStart = null;
      state.g.elapsed = Math.max(state.g.elapsed, state.soloBase);
    }
    saveDailyGame();
  }

  function startDailyAttempt() {
    const day = dailyDayKey(), levelKey = dailyLevelKey();
    if (dailyResultFor(day)) { openDailyHub(); return; }   // ya jugado hoy: no hay segundo intento puntuable
    const saved = dailyInProgress(day);
    let g = null, openingCells = null, resumed = false;
    if (saved) {
      const cand = E.deserialize(saved);
      if (cand && cand.level === levelKey && cand.status === 'playing') { g = cand; resumed = true; }
    }
    if (!g) {
      const board = E.createDailyBoard(day, { level: levelKey });
      const started = E.startBoard(board.level, board);
      if (!started) { toast('No se pudo cargar el reto de hoy.'); return; }
      g = started.game; openingCells = started.cells;
      dailyStore.state = { day: day, level: levelKey, game: E.serialize(g) };
      saveDailyStore();
    }
    state.resultToken++;
    state.race = null;
    state.g = g;
    state.soloBase = resumed ? (g.elapsed | 0) : 0;
    state.soloStart = resumed ? Date.now() : null;
    setFace('calm');
    stopDailyHubTimer();
    setAppMode('daily');
    buildBoard();
    if (openingCells) paintRevealed(openingCells, true);
    hideCoach(false);
    updateClock();
    Sound.click();
  }

  function finishDaily(won) {
    const g = state.g; if (!g) return;
    const st = dailyStore.state;
    const day = (st && st.day) || dailyDayKey();
    const elapsed = finalizeSoloTimer();
    g.elapsed = elapsed;
    updateHud(true);
    const total = g.rows * g.cols - g.mines;
    const safeRev = Math.min(g.revealedCount, total);
    const pct = won ? 100 : (total ? Math.round((100 * safeRev) / total) : 0);
    const level = normalizeLevel((st && st.level) || g.level || dailyLevelKey());
    const res = { day: day, level: level, won: !!won, time: elapsed, revealed: safeRev, pct: pct, at: Date.now() };
    dailyStore.history[day] = res;
    dailyStore.state = null;
    daily.lastResult = res;
    saveDailyStore();
    hideCoach(true);
    if (daily.group) {
      // reflejo inmediato en el grupo (aunque el broker tarde) y envío al broker
      daily.results.set(day + '|' + daily.group.pid, Object.assign({ pid: daily.group.pid, name: daily.group.name }, res));
      publishDailyResult(res);
      queueDailyRender();
    }
    if (won) { Sound.win(); buzz([18, 40, 18, 40, 70]); confetti(44); }
    else { Sound.lose(); buzz([45, 50, 95]); }
    state.resultToken++;
    const token = state.resultToken;
    setTimeout(() => { if (state.resultToken === token && state.g === g) showDailyEnd(res); }, won ? 560 : 1200);
  }

  function personalDailyStats() {
    const today = dailyDayKey();
    const days = Object.keys(dailyStore.history).filter((d) => d <= today).sort();
    let wins = 0, best = null, sum = 0, cnt = 0;
    days.forEach((d) => { const r = dailyStore.history[d]; if (r && r.won) { wins++; if (best == null || r.time < best) best = r.time; sum += r.time; cnt++; } });
    const played = new Set(days);
    const keyOf = (dt) => dt.toISOString().slice(0, 10);
    let d = new Date(today + 'T12:00:00Z');
    if (!played.has(keyOf(d))) d = new Date(d.getTime() - 86400000);
    let streak = 0; while (played.has(keyOf(d))) { streak++; d = new Date(d.getTime() - 86400000); }
    return { days: days.length, wins: wins, best: best, avg: cnt ? sum / cnt : null, streak: streak };
  }

  // ---------- grupo: temas MQTT y publicación ----------
  const topicTail = (t) => { const s = String(t || ''); return s.slice(s.lastIndexOf('/') + 1); };
  const gMembersWild = (code) => G_NS + code + '/members/+';
  const gResultsWild = (code) => G_NS + code + '/day/+/+';
  const gMemberTopic = (code, pid) => G_NS + code + '/members/' + pid;
  const gResultTopic = (code, day, pid) => G_NS + code + '/day/' + day + '/' + pid;

  function parseMember(pid, msg) {
    if (!msg || typeof msg !== 'object' || !pid || msg.pid !== pid) return null;
    return { pid: String(msg.pid), name: cleanName(msg.name, 'Jugador'), joinedAt: Number(msg.joinedAt) || 0, level: normalizeLevel(msg.level) };
  }
  function parseResult(msg) {
    if (!msg || typeof msg !== 'object' || !msg.pid || !/^\d{4}-\d{2}-\d{2}$/.test(msg.day || '')) return null;
    return {
      pid: String(msg.pid), name: cleanName(msg.name, 'Jugador'), day: msg.day, level: normalizeLevel(msg.level),
      won: !!msg.won, time: Math.max(0, Math.min(359999, Number(msg.time) || 0)),
      revealed: Math.max(0, Number(msg.revealed) || 0), pct: Math.max(0, Math.min(100, Math.round(Number(msg.pct) || 0))),
      at: Number(msg.at) || 0,
    };
  }
  // Dificultad del grupo: la que comparten sus fichas de miembro (los grupos antiguos sin campo juegan Intermedio).
  function pickGroupLevel(members) {
    const counts = new Map();
    members.forEach((m) => {
      const lv = normalizeLevel(m && m.level);
      counts.set(lv, (counts.get(lv) || 0) + 1);
    });
    let best = E.DAILY_LEVEL, bestN = -1;
    counts.forEach((n, lv) => {
      if (n > bestN || (n === bestN && lv === E.DAILY_LEVEL)) { best = lv; bestN = n; }
    });
    return best;
  }
  function onGroupMemberMessage(msg, topic) {
    if (!daily.group) return;
    const pid = topicTail(topic);
    if (msg == null) { if (pid && daily.members.delete(pid)) queueDailyRender(); return; }
    const m = parseMember(pid, msg); if (!m) return;
    daily.members.set(m.pid, m);
    queueDailyRender();
  }
  function onGroupResultMessage(msg, topic) {
    if (!daily.group) return;
    if (msg == null) {
      // resultado retirado (alguien ha salido del grupo): quítalo también de la vista
      const m = String(topic || '').match(/\/day\/(\d{4}-\d{2}-\d{2})\/([^/]+)$/);
      if (m && daily.results.delete(m[1] + '|' + m[2])) queueDailyRender();
      return;
    }
    const r = parseResult(msg); if (!r) return;
    const key = r.day + '|' + r.pid, prev = daily.results.get(key);
    if (!prev || (r.at || 0) >= (prev.at || 0)) daily.results.set(key, r);
    queueDailyRender();
  }
  function queueDailyRender() {
    if (daily.renderQueued) return;
    daily.renderQueued = true;
    setTimeout(() => {
      daily.renderQueued = false;
      if (state.mode === 'daily-hub') renderDailyHub();
      else if (state.mode === 'daily' && daily.lastResult && endUi.open && endUi.view === 'result') {
        updateDailyResultGroupHint(daily.lastResult);
      }
    }, 90);
  }
  function subscribeGroupTopics(code) {
    if (daily.subscribedCode === code) return;
    unsubscribeGroupTopics();
    cloudSubscribe(gMembersWild(code), onGroupMemberMessage);
    cloudSubscribe(gResultsWild(code), onGroupResultMessage);
    daily.subscribedCode = code;
  }
  function unsubscribeGroupTopics() {
    if (!daily.subscribedCode) return;
    cloudUnsubscribe(gMembersWild(daily.subscribedCode), onGroupMemberMessage);
    cloudUnsubscribe(gResultsWild(daily.subscribedCode), onGroupResultMessage);
    daily.subscribedCode = null;
  }
  function publishMemberRecord() {
    const grp = daily.group; if (!grp) return;
    cloudPublish(gMemberTopic(grp.code, grp.pid), { v: 1, pid: grp.pid, name: grp.name, joinedAt: grp.joinedAt || Date.now(), seenAt: Date.now(), level: normalizeLevel(grp.level) }, { retain: true, qos: 1, expiry: GROUP_MEMBER_TTL });
  }
  function publishDailyResult(res) {
    const grp = daily.group; if (!grp || !res) return;
    cloudPublish(gResultTopic(grp.code, res.day, grp.pid), {
      v: 1, pid: grp.pid, name: grp.name, day: res.day, level: resultLevel(res), won: !!res.won,
      time: res.time | 0, revealed: res.revealed | 0, pct: res.pct | 0, at: res.at || Date.now(),
    }, { retain: true, qos: 1, expiry: GROUP_RESULT_TTL });
  }
  function publishDailyHistory() {
    const grp = daily.group; if (!grp) return;
    publishMemberRecord();
    const level = normalizeLevel(grp.level);
    const days = Object.keys(dailyStore.history).sort().slice(-GROUP_STATS_DAYS - 2);
    days.forEach((d) => {
      const r = dailyStore.history[d];
      if (!r || r.day !== d) return;
      if (resultLevel(r) !== level) return;   // no publicar resultados de otra dificultad en este grupo
      daily.results.set(d + '|' + grp.pid, Object.assign({ pid: grp.pid, name: grp.name, level: level }, r));
      publishDailyResult(r);
    });
  }

  // Sondeo de un tema con comodines: espera al SUBACK y un margen para los mensajes retenidos.
  async function probeTopic(topic, fn, waitMs) {
    const c = cloud.client; if (!c || !c.connected) return false;
    cloud.handlers.set(topic, new Set([fn]));
    if (topic.indexOf('+') >= 0) cloud.wild.add(topic);
    const ok = await new Promise((resolve) => {
      let settled = false;
      const fin = (v) => { if (settled) return; settled = true; resolve(v); };
      const t = setTimeout(() => fin(false), 3500);
      try { c.subscribe(topic, { qos: 1 }, () => { clearTimeout(t); fin(true); }); } catch (e) { clearTimeout(t); fin(false); }
    });
    if (ok) await sleep(waitMs == null ? 800 : waitMs);
    cloud.handlers.delete(topic); cloud.wild.delete(topic);
    try { c.unsubscribe(topic); } catch (e) {}
    return ok;
  }
  async function pickGroupCode() {
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = makeCode();
      let taken = false;
      const ok = await probeTopic(gMembersWild(code), (msg, t) => { if (parseMember(topicTail(t), msg)) taken = true; }, 600 + attempt * 60);
      if (ok && !taken) return code;
    }
    return makeCode();
  }

  // ---------- grupo: crear / unirse / salir ----------
  function groupNameFromInput() {
    const nameEl = $('#daily-name');
    const v = (nameEl && nameEl.value ? nameEl.value : '').trim().replace(/\s+/g, ' ').slice(0, 16);
    return cleanName(v, '');
  }
  // Relee el grupo guardado (por si otra pestaña/dispositivo lo cambió) y adopta su identidad.
  function adoptGroup(grp) {
    unsubscribeGroupTopics();
    daily.group = grp;
    savedGroup = grp;
    daily.members.clear(); daily.results.clear();
    daily.connected = false; daily.syncing = false; daily.lastTry = 0;
    if (daily.inviteCode) daily.inviteCode = null;
  }
  function reconcileGroupFromStorage(force) {
    const stored = loadSavedGroup();
    if (stored) {
      if (!daily.group || daily.group.code !== stored.code || daily.group.pid !== stored.pid) {
        adoptGroup(stored);
        return true;
      }
      return false;
    }
    if (force && daily.group) { adoptGroup(null); return true; }
    return false;
  }
  // Si la app ya está en un grupo, muestra su panel en vez de permitir crear/unirse a otro.
  function resumeExistingGroup() {
    if (!daily.group) return false;
    cleanGroupInviteUrl();
    if (state.mode === 'daily-hub') {
      renderDailyHub();
      if (!daily.connected || daily.subscribedCode !== daily.group.code) openGroupSync();
    }
    toast('Ya estás en el grupo ' + daily.group.code + '.');
    return true;
  }

  async function openGroupSync() {
    const grp = daily.group; if (!grp || daily.syncing) return;
    daily.syncing = true; daily.lastTry = Date.now();
    try {
      await cloudConnectRetry();
      if (!daily.group || daily.group.code !== grp.code) { daily.syncing = false; return; }
      subscribeGroupTopics(grp.code);
      daily.connected = true;
      daily.members.set(grp.pid, { pid: grp.pid, name: grp.name, joinedAt: grp.joinedAt || 0, level: normalizeLevel(grp.level) });
      publishMemberRecord();
      const todayRes = dailyResultFor(daily.day || dailyDayKey());
      if (todayRes) {
        daily.results.set(todayRes.day + '|' + grp.pid, Object.assign({ pid: grp.pid, name: grp.name, level: normalizeLevel(grp.level) }, todayRes));
        publishDailyResult(todayRes);
      }
    } catch (e) {
      daily.connected = false;
    } finally {
      daily.syncing = false;
      if (state.mode === 'daily-hub') renderDailyHub();
    }
  }

  async function createGroup() {
    const btn = $('#btn-group-create'); if (btn.disabled) return;
    const nameEl = $('#daily-name');
    const err = $('#group-error'), note = $('#group-note');
    if (err) err.hidden = true;
    if (!daily.group) reconcileGroupFromStorage(false);
    if (resumeExistingGroup()) return;
    const name = groupNameFromInput();
    if (!name) {
      if (err) { err.textContent = 'Escribe tu nombre para crear el grupo.'; err.hidden = false; }
      if (nameEl) { shakeEl(nameEl); nameEl.focus(); }
      return;
    }
    btn.disabled = true; busy(btn, 'Creando grupo…');
    try {
      await cloudConnectRetry();
      const code = await pickGroupCode();
      if (!cloud.client || !cloud.client.connected) throw netErr();
      daily.members.clear(); daily.results.clear();
      const level = groupLevelChoice();
      const grp = { code: code, pid: randId(), name: name, joinedAt: Date.now(), level: level };
      daily.group = grp; savedGroup = grp; saveJSON(LS_GROUP, grp);
      prefs.name = name; prefs.groupLevel = level; savePrefs();
      subscribeGroupTopics(code);
      daily.connected = true;
      daily.members.set(grp.pid, { pid: grp.pid, name: grp.name, joinedAt: grp.joinedAt, level: level });
      publishDailyHistory();
      daily.inviteCode = null;
      cleanGroupInviteUrl();
      if (note) note.hidden = true;
      if (err) err.hidden = true;
      renderDailyHub();
      Sound.click();
    } catch (e) {
      const msg = (e && e.message) || 'No se pudo crear el grupo.';
      if (err) { err.textContent = msg; err.hidden = false; } else toast(msg);
    } finally { btn.disabled = false; busy(btn, null); }
  }

  async function joinGroup() {
    const btn = $('#btn-group-join'); if (btn.disabled) return;
    const codeEl = $('#group-code'), err = $('#group-error'), note = $('#group-note'), nameEl = $('#daily-name');
    const code = (codeEl.value || '').trim().toUpperCase();
    if (err) err.hidden = true;
    if (!/^[A-Z]{4}$/.test(code)) {
      if (err) { err.textContent = 'El código tiene 4 letras.'; err.hidden = false; }
      shakeEl(codeEl); codeEl.focus(); return;
    }
    // Si ya se está en un grupo (o se entró desde otra pestaña), no se crea otra identidad.
    if (!daily.group) reconcileGroupFromStorage(false);
    if (daily.group) {
      if (daily.group.code === code) { if (note) note.hidden = true; resumeExistingGroup(); return; }
      if (err) { err.textContent = 'Ya estás en el grupo ' + daily.group.code + '. Sal del grupo para unirte a otro.'; err.hidden = false; }
      return;
    }
    const name = groupNameFromInput();
    if (!name) {
      if (err) { err.textContent = 'Escribe tu nombre para unirte al grupo.'; err.hidden = false; }
      if (nameEl) { shakeEl(nameEl); nameEl.focus(); }
      return;
    }
    btn.disabled = true; busy(btn, 'Entrando…');
    try {
      await cloudConnectRetry();
      const existingMembers = [];
      const ok = await probeTopic(gMembersWild(code), (msg, t) => {
        const m = parseMember(topicTail(t), msg);
        if (m) existingMembers.push(m);
      }, 950);
      if (!ok) throw new Error('No se pudo comprobar el grupo. Inténtalo de nuevo.');
      if (!existingMembers.length) throw new Error('No existe ningún grupo con ese código. Revisa el código o pide un enlace nuevo.');
      const groupLevel = pickGroupLevel(existingMembers);
      // Si ya hay alguien con ese nombre, ofrecer continuar con ese perfil en vez de duplicarlo.
      let pid = randId(), joinedAt = Date.now(), finalName = name;
      const lower = name.toLocaleLowerCase('es');
      const same = existingMembers.find((m) => m.name.trim().toLocaleLowerCase('es') === lower);
      if (same) {
        let reclaim = false;
        try {
          reclaim = window.confirm('Ya hay un miembro llamado «' + same.name + '» en el grupo.\n\n¿Eres tú? Acepta para continuar con su perfil e historial, o cancela para entrar con otro nombre.');
        } catch (e) { reclaim = false; }
        if (!reclaim) throw new Error('Ese nombre ya está en el grupo. Prueba con otro nombre.');
        pid = same.pid; joinedAt = same.joinedAt || Date.now(); finalName = same.name;
      }
      daily.members.clear(); daily.results.clear();
      const grp = { code: code, pid: pid, name: finalName, joinedAt: joinedAt, level: groupLevel };
      daily.group = grp; savedGroup = grp; saveJSON(LS_GROUP, grp);
      prefs.name = finalName; savePrefs();
      subscribeGroupTopics(code);
      daily.connected = true;
      daily.members.set(grp.pid, { pid: grp.pid, name: grp.name, joinedAt: grp.joinedAt, level: groupLevel });
      publishDailyHistory();
      daily.inviteCode = null;
      cleanGroupInviteUrl();
      if (note) note.hidden = true;
      renderDailyHub();
      Sound.click();
    } catch (e) {
      const msg = (e && e.message) || 'No se pudo entrar en el grupo.';
      if (err) { err.textContent = msg; err.hidden = false; } else toast(msg);
      shakeEl(codeEl);
      if (cloud.handlers.size === 0) cloudClose();
    } finally { btn.disabled = false; busy(btn, null); }
  }

  function resetLeaveGroupButton() {
    daily.leavingArmed = false;
    if (daily.leavingTimer) { clearTimeout(daily.leavingTimer); daily.leavingTimer = null; }
    const btn = $('#btn-group-leave'); if (btn) { btn.disabled = false; btn.textContent = 'Salir del grupo'; }
  }
  function onLeaveGroupClick() {
    const btn = $('#btn-group-leave'); if (!btn || btn.disabled) return;
    if (!daily.leavingArmed) {
      daily.leavingArmed = true; btn.textContent = '¿Seguro? Toca otra vez';
      daily.leavingTimer = setTimeout(resetLeaveGroupButton, 3200);
      return;
    }
    resetLeaveGroupButton();
    doLeaveGroup();
  }
  async function doLeaveGroup() {
    const grp = daily.group; if (!grp) return;
    const btn = $('#btn-group-leave'); if (btn) btn.disabled = true;
    const days = new Set(Object.keys(dailyStore.history));
    daily.results.forEach((r) => { if (r.pid === grp.pid) days.add(r.day); });
    if (cloud.client && cloud.client.connected) {
      const jobs = [cloudPublish(gMemberTopic(grp.code, grp.pid), null, { retain: true, qos: 1 })];
      days.forEach((d) => jobs.push(cloudPublish(gResultTopic(grp.code, d, grp.pid), null, { retain: true, qos: 1 })));
      await Promise.race([Promise.allSettled(jobs), sleep(700)]);
    }
    unsubscribeGroupTopics();
    daily.group = null; savedGroup = null; saveJSON(LS_GROUP, null);
    daily.members.clear(); daily.results.clear(); daily.connected = false;
    if (!cloud.handlers.size) cloudClose();
    resetLeaveGroupButton();
    renderDailyHub();
    toast('Has salido del grupo');
  }

  function cleanGroupInviteUrl() {
    try {
      const u = new URL(location.href);
      if (!u.searchParams.has('grupo') && !u.searchParams.has('reto')) return;
      u.searchParams.delete('grupo'); u.searchParams.delete('reto');
      history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    } catch (e) {}
  }

  // ---------- clasificación y estadísticas del grupo ----------
  function dailyLeaderboard(day) {
    const map = new Map();
    const add = (pid, name) => {
      if (!pid) return;
      if (!map.has(pid)) map.set(pid, { pid: pid, name: name || 'Jugador', result: null });
      else if (name && map.get(pid).name === 'Jugador') map.get(pid).name = name;
    };
    if (daily.group) add(daily.group.pid, daily.group.name);
    daily.members.forEach((m) => add(m.pid, m.name));
    daily.results.forEach((r) => {
      if (!r || r.day !== day) return;
      if (resultLevel(r) !== dailyLevelKey()) return;
      add(r.pid, r.name);
      const item = map.get(r.pid);
      item.result = r;
      if (r.name) item.name = r.name;
    });
    const rows = Array.from(map.values());
    rows.sort((a, b) => {
      const ra = a.result, rb = b.result;
      if (ra && !rb) return -1;
      if (!ra && rb) return 1;
      if (ra && rb) {
        if (ra.won !== rb.won) return ra.won ? -1 : 1;          // victoria antes que derrota
        if (ra.won) return (ra.time - rb.time) || (ra.at - rb.at); // menos tiempo, mejor
        return (rb.pct - ra.pct) || (ra.time - rb.time);          // derrota: más % despejado, mejor
      }
      return String(a.name).localeCompare(String(b.name), 'es');
    });
    return rows;
  }

  function dailyStats(days) {
    const today = dailyDayKey();
    const cutoff = dailyDayKey(new Date(Date.now() - (days || GROUP_STATS_DAYS) * 86400000));
    const names = new Map();
    if (daily.group) names.set(daily.group.pid, daily.group.name);
    daily.members.forEach((m) => names.set(m.pid, m.name));
    const byPid = new Map();
    daily.results.forEach((r) => {
      if (!r || !r.day || !r.pid || r.day > today) return;
      if (daily.group && resultLevel(r) !== dailyLevelKey()) return;
      if (r.name) names.set(r.pid, r.name);
      if (r.day < cutoff) return;
      let st = byPid.get(r.pid);
      if (!st) { st = { played: new Set(), wins: 0, best: null, sum: 0, cnt: 0 }; byPid.set(r.pid, st); }
      if (st.played.has(r.day)) return;
      st.played.add(r.day);
      if (r.won) { st.wins++; if (st.best == null || r.time < st.best) st.best = r.time; st.sum += r.time; st.cnt++; }
    });
    const keyOf = (dt) => dt.toISOString().slice(0, 10);
    function streakOf(played) {
      if (!played.size) return 0;
      let d = new Date(today + 'T12:00:00Z');
      if (!played.has(keyOf(d))) d = new Date(d.getTime() - 86400000); // si hoy aún no jugó, la racha sigue viva
      let n = 0; while (played.has(keyOf(d))) { n++; d = new Date(d.getTime() - 86400000); }
      return n;
    }
    const all = new Map();
    const push = (pid, name) => {
      const st = byPid.get(pid);
      all.set(pid, {
        pid: pid, name: name || 'Jugador', days: st ? st.played.size : 0, wins: st ? st.wins : 0,
        best: st ? st.best : null, avg: st && st.cnt ? st.sum / st.cnt : null, streak: st ? streakOf(st.played) : 0,
      });
    };
    names.forEach((name, pid) => push(pid, name));
    byPid.forEach((_st, pid) => { if (!all.has(pid)) push(pid, names.get(pid) || 'Jugador'); });
    const list = Array.from(all.values());
    list.sort((a, b) => (b.wins - a.wins) || (b.days - a.days) || ((a.best == null ? 999999 : a.best) - (b.best == null ? 999999 : b.best)) || String(a.name).localeCompare(String(b.name), 'es'));
    return list;
  }

  // ---------- hub del reto diario: render ----------
  function updateDailyMenuRow() {
    const el = $('#menu-daily-sub'); if (!el) return;
    const day = dailyDayKey(), res = dailyResultFor(day), prog = dailyInProgress(day);
    let txt;
    if (res) txt = 'Hecho hoy · ' + (res.won ? fmtTime(res.time) : res.pct + '%') + ' · ver clasificación';
    else if (prog) txt = 'Reto de hoy empezado · continuar';
    else txt = 'El mismo campo para todos cada día';
    el.textContent = daily.group ? 'Grupo ' + daily.group.code + ' · ' + txt : txt;
  }

  function renderDailyHub() {
    const day = dailyDayKey();
    daily.day = day;
    const lv = E.LEVELS[dailyLevelKey()];
    const dateEl = $('#daily-date'); if (dateEl) dateEl.textContent = dailyDateLabel(day);
    const metaEl = $('#daily-meta'); if (metaEl) metaEl.textContent = 'Reto de hoy · ' + lv.name + ' · ' + lv.cols + '×' + lv.rows + ' · ' + lv.mines + ' minas · sin adivinar';
    const countEl = $('#daily-count'); if (countEl) countEl.textContent = 'Nuevo reto en ' + fmtCountdown(msToNextDaily());
    const res = dailyResultFor(day), prog = dailyInProgress(day);
    const statusEl = $('#daily-status'), playBtn = $('#btn-daily-play');
    const st = personalDailyStats();
    const personal = st.days
      ? 'Llevas ' + st.days + (st.days === 1 ? ' día' : ' días') + ' de reto · ' + st.wins + (st.wins === 1 ? ' victoria' : ' victorias') +
        (st.best != null ? ' · mejor ' + fmtTime(st.best) : '') + (st.streak > 1 ? ' · racha de ' + st.streak + ' días' : '') + '.'
      : '';
    if (res) {
      statusEl.className = 'daily-status ' + (res.won ? 'is-won' : 'is-lost');
      const head = res.won
        ? '¡Hecho! Has despejado el campo en ' + fmtTime(res.time) + '.'
        : 'Hecho: pisaste una mina (' + res.pct + '% despejado, ' + fmtTime(res.time) + ').';
      statusEl.innerHTML = '<strong>' + escapeHtml(head) + '</strong>' +
        (personal ? '<span>' + escapeHtml(personal) + '</span>' : '') +
        '<span class="daily-next">Vuelve mañana para el siguiente reto.</span>';
      playBtn.hidden = true;
    } else if (prog) {
      const gEl = prog.elapsed | 0;
      statusEl.className = 'daily-status is-progress';
      statusEl.innerHTML = '<strong>Reto de hoy empezado' + (gEl ? ' · ' + fmtTime(gEl) : '') + '.</strong>' +
        '<span>Un solo intento cuenta. Puedes terminarlo cuando quieras.</span>' + (personal ? '<span>' + escapeHtml(personal) + '</span>' : '');
      playBtn.hidden = false; playBtn.textContent = 'Continuar el reto de hoy';
    } else {
      statusEl.className = 'daily-status';
      statusEl.innerHTML = '<strong>Aún no has jugado el reto de hoy.</strong>' +
        '<span>Un solo intento cuenta para la clasificación. El campo es el mismo para todos.</span>' + (personal ? '<span>' + escapeHtml(personal) + '</span>' : '');
      playBtn.hidden = false; playBtn.textContent = 'Jugar el reto de hoy';
    }
    const noGroup = $('#daily-nogroup'), grpEl = $('#daily-group');
    if (!daily.group) {
      noGroup.hidden = false; grpEl.hidden = true;
      const nameEl = $('#daily-name');
      if (nameEl && document.activeElement !== nameEl) nameEl.value = (prefs.name && prefs.name !== 'Jugador') ? prefs.name : '';
      renderGroupLevels();
      return;
    }
    noGroup.hidden = true; grpEl.hidden = false;
    renderGroupSection(day);
  }

  function renderGroupSection(day) {
    const grp = daily.group; if (!grp) return;
    // código grande (fichas como en el duelo)
    const codeEl = $('#group-code-big');
    if (codeEl && codeEl.dataset.code !== grp.code) {
      codeEl.dataset.code = grp.code;
      codeEl.innerHTML = grp.code.split('').map((ch, i) => '<span style="--d:' + (i * 70) + 'ms">' + ch + '</span>').join('');
    }
    // enlace + QR de invitación
    const basePath = location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
    const inviteUrl = location.origin + basePath + '?grupo=' + grp.code;
    const linkEl = $('#group-link'); if (linkEl) linkEl.textContent = inviteUrl.replace(/^https?:\/\//, '');
    const copyBtn = $('#btn-copy-group-link'); if (copyBtn) copyBtn.dataset.url = inviteUrl;
    const qr = $('#group-qr'), qrCard = qr ? qr.closest('.qr-card') : null;
    if (qr && qr.dataset.url !== inviteUrl) {
      qr.dataset.url = inviteUrl;
      let src = '';
      try { if (typeof window.qrcode === 'function') { const q = window.qrcode(0, 'M'); q.addData(inviteUrl); q.make(); src = q.createDataURL(6, 2); } } catch (e) { src = ''; }
      if (src) { qr.onload = () => { qrCard.hidden = false; }; qr.onerror = () => { qrCard.hidden = true; }; qr.src = src; }
      else if (qrCard) qrCard.hidden = true;
    }
    // filas de hoy
    const rows = dailyLeaderboard(day);
    const count = rows.length || 1;
    const chip = $('#group-count-chip'); if (chip) chip.textContent = count + (count === 1 ? ' miembro' : ' miembros');
    const lvChip = $('#group-level-chip');
    if (lvChip) lvChip.textContent = E.LEVELS[normalizeLevel(grp.level)].name;
    const tdate = $('#group-today-date'); if (tdate) tdate.textContent = dailyDateLabel(day).replace(/^Hoy, /, '');
    const board = $('#daily-board');
    let html = '', pos = 0;
    rows.forEach((row) => {
      const isMe = row.pid === grp.pid, r = row.result;
      let cls = 'pending', main = 'Pendiente', sub = 'Aún no lo ha hecho', rank = '<span class="daily-rank">·</span>';
      if (r) {
        pos++;
        if (r.won) { cls = 'won'; main = fmtTime(r.time); sub = 'campo despejado'; }
        else { cls = 'lost'; main = r.pct + '%'; sub = 'pisó una mina'; }
        rank = '<span class="daily-rank' + (pos <= 3 ? ' top' : '') + '">' + pos + 'º</span>';
      }
      html += '<li class="daily-row ' + cls + (isMe ? ' is-me' : '') + '">' + rank +
        '<div class="daily-who"><strong>' + escapeHtml(row.name) + (isMe ? ' <em>(tú)</em>' : '') + '</strong><span>' + escapeHtml(sub) + '</span></div>' +
        '<div class="daily-time"><b>' + escapeHtml(main) + '</b></div></li>';
    });
    if (board) board.innerHTML = html;
    // estadísticas (últimos 30 días)
    const stats = dailyStats(GROUP_STATS_DAYS);
    const body = $('#daily-stats-body');
    if (body) {
      body.innerHTML = stats.map((s) => {
        const isMe = s.pid === grp.pid;
        return '<tr' + (isMe ? ' class="is-me"' : '') + '><th scope="row">' + escapeHtml(s.name) + (isMe ? ' <em>(tú)</em>' : '') + '</th>' +
          '<td>' + s.days + '</td><td>' + s.wins + '</td><td>' + (s.best == null ? '—' : fmtTime(s.best)) + '</td>' +
          '<td>' + (s.avg == null ? '—' : fmtTime(Math.round(s.avg))) + '</td><td>' + (s.streak ? String(s.streak) : '—') + '</td></tr>';
      }).join('');
    }
    const status = $('#group-status');
    if (status) {
      if (daily.connected) {
        status.classList.remove('waiting');
        status.textContent = count <= 1
          ? 'Comparte el código o el enlace: tus amigos aparecerán aquí al unirse.'
          : 'En directo: los resultados de tus amigos aparecen solos.';
      } else if (daily.syncing) {
        status.classList.add('waiting'); status.textContent = 'Conectando con el grupo…';
      } else {
        status.classList.add('waiting'); status.textContent = 'Sin conexión. Reintentando…';
      }
    }
  }

  function startDailyHubTimer() { stopDailyHubTimer(); daily.hubTimer = setInterval(dailyHubTick, 1000); }
  function stopDailyHubTimer() { if (daily.hubTimer) { clearInterval(daily.hubTimer); daily.hubTimer = null; } }
  function dailyHubTick() {
    if (state.mode !== 'daily-hub') { stopDailyHubTimer(); return; }
    const countEl = $('#daily-count'); if (countEl) countEl.textContent = 'Nuevo reto en ' + fmtCountdown(msToNextDaily());
    const k = dailyDayKey();
    if (k !== daily.day) { daily.day = k; renderDailyHub(); }
    if (daily.group && !daily.connected && !daily.syncing && Date.now() - daily.lastTry > 6000) openGroupSync();
  }

  function openDailyHub(opts) {
    opts = opts || {};
    daily.day = dailyDayKey();
    setAppMode('daily-hub');
    const noteEl = $('#group-note'), err = $('#group-error'), codeEl = $('#group-code'), nameEl = $('#daily-name');
    if (noteEl) noteEl.hidden = true;
    if (err) err.hidden = true;
    if (nameEl && document.activeElement !== nameEl) nameEl.value = (prefs.name && prefs.name !== 'Jugador') ? prefs.name : '';
    if (!daily.group) reconcileGroupFromStorage(false);
    if (daily.group) {
      if (opts.invite && opts.invite !== daily.group.code) {
        toast('Ya estás en el grupo ' + daily.group.code + '. Sal del grupo para unirte a otro.');
        cleanGroupInviteUrl();
      }
    } else if (opts.invite) {
      daily.inviteCode = opts.invite;
      if (codeEl) codeEl.value = opts.invite;
      if (noteEl) {
        noteEl.innerHTML = 'Te han invitado al grupo <strong>' + escapeHtml(opts.invite) + '</strong>. Escribe tu nombre y pulsa <strong>Unirse</strong>.';
        noteEl.hidden = false;
      }
    } else {
      daily.inviteCode = null;
      if (codeEl) codeEl.value = '';
    }
    if (daily.leavingArmed) resetLeaveGroupButton();
    renderDailyHub();
    startDailyHubTimer();
    if (daily.group) {
      if (!daily.connected || daily.subscribedCode !== daily.group.code) openGroupSync();
    } else if (!cloud.handlers.size && cloud.client) {
      cloudClose();
    }
    Sound.click();
  }

  function returnToDailyHub() {
    state.resultToken++;
    daily.day = dailyDayKey();
    setAppMode('daily-hub');
    renderDailyHub();
    startDailyHubTimer();
    if (daily.group && (!daily.connected || daily.subscribedCode !== daily.group.code)) openGroupSync();
  }

  function closeDailyHub() {
    stopDailyHubTimer();
    unsubscribeGroupTopics();
    daily.connected = false; daily.syncing = false; daily.inviteCode = null;
    daily.members.clear(); daily.results.clear();
    daily.lastTry = 0;
  }

  function onHudExit() {
    if (state.mode === 'daily') {
      pauseDailyTimer();
      returnToDailyHub();
    } else {
      exitRace();
    }
  }

  // ---------- resultado del reto diario (panel inferior, sin tapar el tablero) ----------
  function updateDailyResultGroupHint(res) {
    if (!daily.group) { setEndHint(null); return; }
    const pid = daily.group.pid;
    const played = dailyLeaderboard(res.day).filter((r) => r.result);
    const pos = played.findIndex((r) => r.pid === pid) + 1;
    const n = played.length;
    let msg;
    if (pos === 1 && n > 1) msg = '¡Lideras el grupo hoy! ' + n + ' ya lo habéis hecho.';
    else if (pos > 1 && n > 1) msg = 'Hoy vas ' + pos + 'º de ' + n + ' en el grupo.';
    else if (pos === 1) msg = 'Eres el primero del grupo en completar el reto de hoy.';
    else msg = 'Resultado guardado en tu grupo.';
    if (!daily.connected) msg += ' Sin conexión: se enviará al reconectar.';
    else if (n <= 1) msg += ' A ver quién lo hace antes que tú.';
    setEndHint(msg);
  }
  function showDailyEnd(res) {
    const won = !!res.won;
    const badge = $('#end-badge'), title = $('#end-title'), sub = $('#end-sub');
    badge.className = 'end-badge ' + (won ? 'win' : 'lose');
    badge.innerHTML = won ? endIcons.trophy : endIcons.mine;
    title.textContent = won ? '¡Reto diario superado!' : '¡BOOM!';
    const lvName = E.LEVELS[resultLevel(res)].name;
    sub.textContent = won
      ? lvName + ' · ' + fmtTime(res.time) + ' · campo despejado.'
      : 'Reto de hoy (' + lvName + '): ' + res.pct + '% despejado en ' + fmtTime(res.time) + '.';
    setEndCompare(null);
    updateDailyResultGroupHint(res);
    const canReview = !won && !!state.review;
    let actions = '';
    if (canReview) actions += '<button type="button" id="end-primary" class="btn btn-primary" data-act="review">¿Qué falló?</button>';
    actions += '<button type="button" id="' + (canReview ? 'end-secondary' : 'end-primary') + '" class="btn ' + (canReview ? 'btn-secondary' : 'btn-primary') + '" data-act="hub">Ver clasificación</button>';
    $('#end-actions').innerHTML = actions;
    showEndPane('result');
    openEndDock();
    queueLayout();
  }

  /* ============================================================
     FIN DE PARTIDA: panel inferior (deja ver el tablero) + revisión
     ============================================================ */
  const endUi = { open: false, view: 'result', sig: '' };
  const endIcons = {
    trophy: ICON.trophy,
    mine: ICON.mineBig,
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.4"/><path d="M15.8 15.8L21 21"/><path d="M11 8.3v3.3"/><circle cx="11" cy="14.4" r=".8" fill="currentColor" stroke="none"/></svg>',
  };

  function resetEndDock() {
    endUi.open = false; endUi.view = 'result'; endUi.sig = '';
    state.review = null;
    const d = $('#end-dock'); if (d) d.hidden = true;
  }
  function openEndDock() {
    endUi.open = true;
    const d = $('#end-dock'); if (d) d.hidden = false;
    showEndPane(endUi.view);
  }
  function showEndPane(view) {
    endUi.view = view;
    const res = $('#end-result'), rev = $('#end-rev');
    if (res) res.hidden = view !== 'result';
    if (rev) rev.hidden = view !== 'review';
  }
  function setEndCompare(html) {
    const el = $('#end-compare'); if (!el) return;
    if (!html) { el.hidden = true; el.innerHTML = ''; return; }
    el.innerHTML = html; el.hidden = false;
  }
  function setEndHint(text) {
    const el = $('#end-hint'); if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ''; return; }
    el.textContent = text; el.hidden = false;
  }

  function leaveDuelFromDock() {
    Sound.click();
    leaveRoom().then(() => showDuelLobby());
  }

  function onEndDockClick(e) {
    const btn = e.target && e.target.closest ? e.target.closest('button[data-act]') : null;
    if (!btn || btn.disabled) return;
    const act = btn.dataset.act;
    Sound.unlock();
    if (act === 'review') enterReview();
    else if (act === 'back') leaveReview();
    else if (act === 'again') { Sound.click(); newSoloGame(state.level); }
    else if (act === 'menu') { openMenu(); }
    else if (act === 'hub') { Sound.click(); returnToDailyHub(); }
    else if (act === 'rematch') hostRematch();
    else if (act === 'request') requestRematch();
    else if (act === 'leave') leaveDuelFromDock();
  }

  /* ---------- revisión: ¿qué falló y qué se podía haber hecho? ---------- */
  // Guarda la posición anterior al fallo y calcula qué casillas eran deducibles como seguras / minas.
  function captureReview(g, snap, res) {
    try {
      const analysis = E.analyzePosition(g.rows, g.cols, g.mines, g.mine, g.adj, snap.revealed, snap.flagged);
      state.review = {
        rows: g.rows, cols: g.cols, mines: g.mines, level: g.level,
        mine: g.mine.slice(), adj: g.adj.slice(),
        revealed: snap.revealed, flagged: snap.flagged,
        fatal: res.exploded,
        wrongFlags: (res.wrongFlags || []).slice(),
        finalMines: (res.mines || []).slice(),
        finalWrong: (res.wrongFlags || []).slice(),
        analysis: analysis,
      };
    } catch (e) { state.review = null; }
  }

  function enterReview() {
    const rv = state.review;
    if (!rv || !endUi.open) return;
    showEndPane('review');
    renderReviewPane();
    paintReviewBoard(rv);
    Sound.click();
    queueLayout();
  }

  function leaveReview() {
    const rv = state.review, g = state.g;
    if (endUi.view !== 'review') return;
    if (rv && g && g.status === 'lost') {
      paintLossBoard(g, { exploded: rv.fatal, mines: rv.finalMines, wrongFlags: rv.finalWrong });
      restoreFace();
    }
    showEndPane('result');
    Sound.click();
    queueLayout();
    if (state.mode === 'duel-race' && duel.room) renderDuelDock(duel.room);
  }

  function reviewSummary(rv) {
    const an = rv.analysis || { safe: [], mines: [], solved: false };
    const safeN = an.safe.length, mineN = an.mines.length, wrongN = rv.wrongFlags.length;
    let txt;
    if (safeN > 0) {
      txt = 'Con lo que ya sabías, ' + safeN + (safeN === 1 ? ' casilla era 100 % segura' : ' casillas eran 100 % seguras') +
        (mineN > 0 ? ' y ' + mineN + (mineN === 1 ? ' mina se podía deducir' : ' minas se podían deducir') : '') + '.';
      if (!an.solved) txt += ' Con eso se podía seguir deduciendo.';
    } else if (mineN > 0) {
      txt = 'Con lo que ya sabías se podía' + (mineN === 1 ? '' : 'n') + ' deducir ' + mineN + (mineN === 1 ? ' mina' : ' minas') + ', pero ninguna casilla segura: después tocaba arriesgar.';
    } else {
      txt = 'No había ninguna jugada segura deducible: en esa posición tocaba arriesgar.';
    }
    if (wrongN > 0) txt += ' Además, tenías ' + wrongN + (wrongN === 1 ? ' bandera mal puesta.' : ' banderas mal puestas.');
    return txt;
  }

  function renderReviewPane() {
    const rv = state.review; if (!rv) return;
    const an = rv.analysis || { safe: [], mines: [] };
    const safeN = an.safe.length, mineN = an.mines.length, wrongN = rv.wrongFlags.length;
    const badge = $('#rev-badge'); if (badge) badge.innerHTML = endIcons.search;
    const title = $('#rev-title'); if (title) title.textContent = '¿Qué falló?';
    const sub = $('#rev-sub'); if (sub) sub.textContent = reviewSummary(rv);
    const legend = $('#rev-legend');
    if (legend) {
      const parts = [];
      if (safeN > 0) parts.push('<span><i class="lg lg-safe"></i>Segura</span>');
      if (mineN > 0) parts.push('<span><i class="lg lg-mine"></i>Mina deducible</span>');
      parts.push('<span><i class="lg lg-fatal"></i>Aquí fallaste</span>');
      if (wrongN > 0) parts.push('<span><i class="lg lg-wrong"></i>Mala bandera</span>');
      legend.innerHTML = parts.join('');
      legend.hidden = false;
    }
    const acts = ['<button type="button" id="rev-back" class="btn btn-primary" data-act="back">Ver tablero final</button>'];
    if (state.mode === 'solo') {
      acts.push('<button type="button" id="rev-secondary" class="btn btn-secondary" data-act="again">Jugar otra vez</button>');
    } else if (state.mode === 'daily') {
      acts.push('<button type="button" id="rev-secondary" class="btn btn-secondary" data-act="hub">Ver clasificación</button>');
    } else if (state.mode === 'duel-race') {
      const room = duel.room;
      if (room && room.status === 'finished') {
        if (duel.role === 'host') acts.push('<button type="button" id="rev-secondary" class="btn btn-secondary" data-act="rematch">Revancha</button>');
        else if (room.rematchRequest) acts.push('<button type="button" id="rev-secondary" class="btn btn-secondary" data-act="request" disabled>Revancha pedida</button>');
        else acts.push('<button type="button" id="rev-secondary" class="btn btn-secondary" data-act="request">Pedir revancha</button>');
      }
    }
    const box = $('#rev-actions'); if (box) box.innerHTML = acts.join('');
  }

  // Pinta la posición anterior al fallo con las pistas: segura (verde), mina deducible (azul), tu fallo (rojo).
  function paintReviewBoard(rv) {
    const g = state.g; if (!g || !state.cellEls) return;
    const n = rv.rows * rv.cols;
    const safe = new Set(rv.analysis ? rv.analysis.safe : []);
    const dedMines = new Set(rv.analysis ? rv.analysis.mines : []);
    const wrong = new Set(rv.wrongFlags || []);
    for (let i = 0; i < n; i++) {
      const el = state.cellEls[i]; if (!el) continue;
      el.classList.remove('just', 'pressing', 'nudge', 'pop', 'auto', 'exploded', 'mine-shown', 'wrong-flag', 'rev-safe', 'rev-mine', 'rev-fatal', 'rev-wrong');
      el.style.removeProperty('--d');
      if (rv.revealed[i]) {
        const k = rv.adj[i];
        el.className = 'cell revealed';
        el.dataset.n = k ? String(k) : '';
        el.textContent = k ? String(k) : '';
        el.setAttribute('aria-label', k ? 'Descubierta, ' + k : 'Descubierta, vacía');
      } else if (i === rv.fatal) {
        el.className = 'cell exploded rev-fatal';
        el.dataset.n = '';
        el.innerHTML = ICON.mine;
        el.setAttribute('aria-label', 'Aquí pisaste la mina');
      } else if (rv.flagged[i]) {
        if (wrong.has(i)) {
          el.className = 'cell wrong-flag rev-wrong';
          el.dataset.n = '';
          el.innerHTML = ICON.wrongFlag;
          el.setAttribute('aria-label', 'Bandera incorrecta');
        } else {
          el.className = 'cell flagged';
          el.dataset.n = '';
          el.innerHTML = ICON.flag;
          el.setAttribute('aria-label', 'Bandera correcta');
        }
      } else if (dedMines.has(i)) {
        el.className = 'cell rev-mine';
        el.dataset.n = '';
        el.innerHTML = ICON.flag;
        el.setAttribute('aria-label', 'Mina deducible: podías haberla marcado');
      } else if (safe.has(i)) {
        el.className = 'cell rev-safe';
        el.dataset.n = '';
        el.textContent = '';
        el.setAttribute('aria-label', 'Casilla segura: podías haber tocado aquí');
      } else {
        el.className = 'cell';
        el.dataset.n = '';
        el.textContent = '';
        el.setAttribute('aria-label', 'Celda oculta');
      }
    }
  }

  /* ============================================================
     Eventos
     ============================================================ */
  function bindEvents() {
    // Clic fantasma: cualquier gesto nuevo desarma la guarda; el primer click sintético tras tocar el tablero se descarta.
    document.addEventListener('pointerdown', () => { clickGuard.armed = false; }, true);
    document.addEventListener('click', (e) => {
      if (!clickGuard.armed) return;
      clickGuard.armed = false;
      if (e.detail !== 0 && performance.now() - clickGuard.at < 500) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    // sincroniza la pertenencia a un grupo entre pestañas de la misma app
    window.addEventListener('storage', (e) => {
      if (e.key !== LS_GROUP) return;
      if (!reconcileGroupFromStorage(true)) return;
      if (state.mode === 'daily-hub') {
        renderDailyHub();
        if (daily.group) openGroupSync();
      }
    });

    // tablero
    const board = $('#board');
    board.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointercancel', onPointerCancel);
    board.addEventListener('contextmenu', onContextMenu);
    board.addEventListener('click', onBoardClick);

    // HUD
    $('#btn-menu').addEventListener('click', openMenu);
    $('#btn-hud-exit').addEventListener('click', onHudExit);
    $('#flag-mode').addEventListener('click', () => {
      prefs.flagMode = !prefs.flagMode; savePrefs();
      updateFlagBtn(); Sound.click(); buzz(10);
    });
    $('#face-btn').addEventListener('click', () => {
      if (state.mode === 'duel-race' || state.mode === 'daily') return;
      Sound.click();
      newSoloGame(state.level);
    });

    // menú
    $('#menu-levels').addEventListener('click', (e) => {
      const b = e.target.closest ? e.target.closest('.level-opt') : null;
      if (!b || !E.LEVELS[b.dataset.level]) return;
      const lvl = b.dataset.level;
      closeOverlay('ov-menu', true);
      Sound.click();
      if (lvl !== state.level) loadSoloLevel(lvl);
    });
    $('#menu-daily').addEventListener('click', () => { closeOverlay('ov-menu', true); saveSoloGame(); openDailyHub(); });
    $('#menu-duel').addEventListener('click', () => { closeOverlay('ov-menu', true); openDuelLobby(); });
    $('#menu-stats').addEventListener('click', () => {
      closeOverlay('ov-menu', true); renderStats(); resetStatsButton(); openOverlay('ov-stats'); Sound.click();
    });
    $('#menu-settings').addEventListener('click', () => {
      closeOverlay('ov-menu', true); syncSettingsUI(); openOverlay('ov-settings'); Sound.click();
    });

    // overlays: cerrar con botones, fondo o Escape
    $$('[data-close]').forEach((b) => b.addEventListener('click', () => closeOverlay(b.dataset.close)));
    $$('.overlay').forEach((ov) => {
      ov.addEventListener('click', (e) => { if (e.target === ov) closeOverlay(ov.id); });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlayStack.length) closeOverlay(overlayStack[overlayStack.length - 1]);
    });

    // panel de fin de partida (resultado / revisión)
    $('#end-dock').addEventListener('click', onEndDockClick);

    // estadísticas
    $('#btn-reset-stats').addEventListener('click', () => {
      const btn = $('#btn-reset-stats');
      if (!resetArmed) {
        resetArmed = true; btn.textContent = '¿Seguro? Toca otra vez';
        clearTimeout(resetTimer); resetTimer = setTimeout(resetStatsButton, 3000);
        return;
      }
      resetArmed = false; clearTimeout(resetTimer); btn.textContent = 'Borrar estadísticas';
      for (const k of E.LEVEL_ORDER) stats[k] = blankStats();
      saveStats(); renderStats(); toast('Estadísticas borradas');
    });

    // ajustes
    $('#theme-seg').addEventListener('click', (e) => {
      const b = e.target.closest ? e.target.closest('button[data-theme-choice]') : null;
      if (!b) return;
      setThemeChoice(b.dataset.themeChoice); Sound.click();
    });
    $('#opt-sound').addEventListener('change', (e) => { prefs.sound = e.target.checked; savePrefs(); if (prefs.sound) { Sound.unlock(); Sound.click(); } });
    $('#opt-haptics').addEventListener('change', (e) => { prefs.haptics = e.target.checked; savePrefs(); if (prefs.haptics) buzz(18); });
    $('#opt-noguess').addEventListener('change', (e) => {
      prefs.noGuess = e.target.checked; savePrefs();
      if (state.mode === 'solo' && state.g && state.g.status === 'ready' && state.g.flags === 0) newSoloGame(state.level);
      else toast('Se aplicará a las nuevas partidas');
    });
    $('#opt-loupe').addEventListener('change', (e) => {
      prefs.tapLoupe = e.target.checked; savePrefs();
      if (!prefs.tapLoupe) hideTapLoupe();
    });

    // reto diario: dificultad al crear grupo
    $('#group-levels').addEventListener('click', (e) => {
      const b = e.target.closest ? e.target.closest('.level-opt') : null;
      if (!b || !E.LEVELS[b.dataset.level]) return;
      prefs.groupLevel = b.dataset.level; savePrefs(); renderGroupLevels(); Sound.click();
    });

    // duelo: lobby
    $('#duel-levels').addEventListener('click', (e) => {
      const b = e.target.closest ? e.target.closest('.level-opt') : null;
      if (!b || !E.LEVELS[b.dataset.level]) return;
      prefs.duelLevel = b.dataset.level; savePrefs(); renderDuelLevels(); Sound.click();
    });
    $('#duel-opening').addEventListener('click', (e) => {
      const b = e.target.closest ? e.target.closest('button[data-opening]') : null;
      if (!b) return;
      prefs.duelOpening = b.dataset.opening === 'covered' ? 'covered' : 'shown';
      savePrefs(); renderDuelOpening(); Sound.click();
    });
    $('#duel-mine').addEventListener('click', (e) => {
      const b = e.target.closest ? e.target.closest('button[data-mine]') : null;
      if (!b) return;
      prefs.duelMineRule = b.dataset.mine === 'penalty30' ? 'penalty30' : 'end';
      savePrefs(); renderDuelMine(); Sound.click();
    });
    $('#duel-name').addEventListener('change', (e) => {
      const v = (e.target.value || '').trim().replace(/\s+/g, ' ').slice(0, 16);
      prefs.name = v || 'Jugador'; e.target.value = prefs.name; savePrefs();
    });
    $('#btn-create').addEventListener('click', () => { Sound.unlock(); createRoom(); });
    $('#join-form').addEventListener('submit', (e) => { e.preventDefault(); Sound.unlock(); joinRoom(); });
    $('#join-code').addEventListener('input', (e) => {
      e.target.value = (e.target.value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    });
    $('#btn-copy-link').addEventListener('click', async () => {
      const url = $('#btn-copy-link').dataset.url || '';
      const ok = await copyText(url);
      toast(ok ? 'Enlace copiado' : 'No se pudo copiar. Mantén pulsado el enlace.');
    });

    // duelo: sala de espera y carrera (el resultado se gestiona en #end-dock)
    $('#btn-lobby-back').addEventListener('click', goSolo);
    $('#btn-start').addEventListener('click', startDuel);
    $('#btn-leave-wait').addEventListener('click', async () => { await leaveRoom(); showDuelLobby(); });

    // reto diario y grupo
    $('#btn-daily-back').addEventListener('click', () => { closeDailyHub(); goSolo(); });
    $('#btn-daily-play').addEventListener('click', () => { Sound.unlock(); startDailyAttempt(); });
    $('#btn-group-create').addEventListener('click', () => { Sound.unlock(); createGroup(); });
    $('#group-join-form').addEventListener('submit', (e) => { e.preventDefault(); Sound.unlock(); joinGroup(); });
    $('#group-code').addEventListener('input', (e) => {
      e.target.value = (e.target.value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    });
    $('#daily-name').addEventListener('change', (e) => {
      const v = (e.target.value || '').trim().replace(/\s+/g, ' ').slice(0, 16);
      e.target.value = v;
      if (v && v !== 'Jugador') { prefs.name = v; savePrefs(); }
    });
    $('#btn-copy-group-link').addEventListener('click', async () => {
      const url = $('#btn-copy-group-link').dataset.url || '';
      const ok = await copyText(url);
      toast(ok ? 'Enlace copiado' : 'No se pudo copiar. Mantén pulsado el enlace.');
    });
    $('#btn-group-leave').addEventListener('click', onLeaveGroupClick);

    // tamaño / orientación
    if (window.ResizeObserver) {
      const vp = $('#board-viewport');
      try { new ResizeObserver(queueLayout).observe(vp); } catch (e) {}
    }
    window.addEventListener('resize', queueLayout);
    window.addEventListener('orientationchange', () => setTimeout(queueLayout, 250));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', queueLayout);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) queueLayout(); });
    // desbloquear audio con el primer gesto
    window.addEventListener('pointerdown', () => Sound.unlock(), { once: true, passive: true });
  }

  /* ============================================================
     Inicio
     ============================================================ */
  async function init() {
    applyTheme();
    bindEvents();
    updateFlagBtn();
    syncSettingsUI();
    setInterval(updateClock, 200);

    const params = new URLSearchParams(location.search);
    const sala = (params.get('sala') || params.get('code') || '').trim().toUpperCase();
    const grupo = (params.get('grupo') || params.get('reto') || '').trim().toUpperCase();

    // Cargar el juego individual de fondo (también sirve de respaldo al salir del duelo)
    state.mode = 'solo';
    if (readDuelSession()) {
      loadSoloLevel(state.level);
      const ok = await tryResumeDuel();
      if (ok) return;
    }
    if (sala && /^[A-Z]{4}$/.test(sala)) {
      loadSoloLevel(state.level);
      showDuelLobby(sala);
      return;
    }
    if (grupo && /^[A-Z]{4}$/.test(grupo)) {
      loadSoloLevel(state.level);
      openDailyHub({ invite: grupo });
      return;
    }
    const today = dailyDayKey();
    if (!dailyResultFor(today) && dailyInProgress(today)) {
      loadSoloLevel(state.level);
      startDailyAttempt();
      if (daily.group) openGroupSync();   // reconecta el grupo para enviar el resultado al terminar
      return;
    }
    loadSoloLevel(state.level);
  }

  /* ============================================================
     Puente para la capa de cuenta y amigos (assets/account.js)
     ============================================================ */
  window.BMApp = {
    openOverlay: openOverlay,
    closeOverlay: closeOverlay,
    toast: toast,
    copyText: copyText,
    levelName: (key) => (E.LEVELS[key] ? E.LEVELS[key].name : 'Intermedio'),
    getLocalAccountData() {
      return {
        name: prefs.name || '',
        stats: JSON.parse(JSON.stringify(stats)),
        dailyHistory: JSON.parse(JSON.stringify(dailyStore.history || {})),
      };
    },
    applyAccountData(data) {
      if (!data || typeof data !== 'object') return;
      if (data.stats && typeof data.stats === 'object') {
        for (const key of E.LEVEL_ORDER) {
          if (data.stats[key] && typeof data.stats[key] === 'object') {
            stats[key] = Object.assign(blankStats(), data.stats[key]);
          }
        }
        saveStats();
      }
      if (data.dailyHistory && typeof data.dailyHistory === 'object') {
        dailyStore.history = data.dailyHistory;
        saveDailyStore();
      }
      if (data.name) {
        const nm = cleanName(data.name, 'Jugador');
        if (nm && nm !== prefs.name) {
          prefs.name = nm; savePrefs();
          const dn = $('#duel-name'); if (dn) dn.value = nm;
          const dayn = $('#daily-name');
          if (dayn && document.activeElement !== dayn) dayn.value = nm !== 'Jugador' ? nm : '';
        }
      }
      if (state.mode === 'daily-hub') renderDailyHub();
    },
    async startAccountDuel(name) {
      const player = cleanName(name, 'Jugador');
      if (duel.code) await leaveRoom().catch(() => {});
      prefs.name = player; savePrefs();
      showDuelLobby();
      const dn = $('#duel-name'); if (dn) dn.value = player;
      await hostCreateRoom(player);
      const room = duel.hostRoom;
      if (!room) throw new Error('No se pudo crear la sala.');
      return { code: room.code, level: room.level };
    },
    async acceptAccountDuel(code, name) {
      const roomCode = String(code || '').trim().toUpperCase();
      const player = cleanName(name, 'Jugador');
      if (state.mode === 'daily') pauseDailyTimer();
      if (duel.code) await leaveRoom().catch(() => {});
      closeOverlay('ov-account', true);
      prefs.name = player; savePrefs();
      showDuelLobby();
      const dn = $('#duel-name'); if (dn) dn.value = player;
      await guestJoinRoom(roomCode, player);
      return true;
    },
    canAcceptDuelInvite() {
      return state.mode !== 'duel-race' && state.mode !== 'duel-wait' && state.mode !== 'duel-lobby';
    },
  };

  // Gancho de depuración solo con ?debug en la URL (para pruebas automatizadas)
  if (/[?&]debug\b/.test(location.search)) {
    window.__bm = {
      state: state, duel: duel, prefs: prefs, stats: stats, E: E, cloud: cloud, daily: daily, dailyStore: dailyStore,
      newSoloGame: newSoloGame, loadSoloLevel: loadSoloLevel, tapIndex: tapIndex, handleResult: handleResult,
      buildBoard: buildBoard, updateHud: updateHud, updateClock: updateClock, applyRoom: applyRoom, showDuelLobby: showDuelLobby,
      enterDuelWait: enterDuelWait, leaveRoom: leaveRoom, handleRoomGone: handleRoomGone, tryResumeDuel: tryResumeDuel,
      openDailyHub: openDailyHub, startDailyAttempt: startDailyAttempt, dailyDayKey: dailyDayKey, dailyLeaderboard: dailyLeaderboard,
      dailyStats: dailyStats, finishDaily: finishDaily, createGroup: createGroup, joinGroup: joinGroup, doLeaveGroup: doLeaveGroup,
      layoutBoard: layoutBoard, paintCell: paintCell, paintRevealed: paintRevealed, openMenu: openMenu, closeOverlay: closeOverlay,
    };
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => { try { navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {}); } catch (e) {} });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
