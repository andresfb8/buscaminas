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
  const prefs = Object.assign({
    theme: 'system', sound: true, haptics: true, noGuess: true, flagMode: false,
    level: 'beginner', duelLevel: 'beginner', name: 'Jugador',
  }, loadJSON(LS_PREFS, {}));
  function savePrefs() { saveJSON(LS_PREFS, prefs); }

  const blankStats = () => ({ played: 0, won: 0, streak: 0, bestStreak: 0, best: null });
  const stats = loadJSON(LS_STATS, null) || {};
  for (const k of E.LEVEL_ORDER) stats[k] = Object.assign(blankStats(), stats[k] || {});
  function saveStats() { saveJSON(LS_STATS, stats); }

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
    mode: 'solo', race: null,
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
    const ref = r.frozenAt != null ? r.frozenAt : serverNow();
    return Math.max(0, Math.min(359999, Math.floor((ref - r.startAt) / 1000)));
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
  function openMenu() {
    renderSoloLevels();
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
    const vp = $('#board-viewport'); if (vp) vp.scrollLeft = 0;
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

  /* ============================================================
     Modos de vista
     ============================================================ */
  function setAppMode(mode) {
    state.mode = mode;
    const app = $('#app'); if (app) app.dataset.mode = mode;
    const inGame = mode === 'solo' || mode === 'duel-race';
    $('#view-game').hidden = !inGame;
    $('#view-duel-lobby').hidden = mode !== 'duel-lobby';
    $('#view-duel-wait').hidden = mode !== 'duel-wait';
    $('#duel-strip').hidden = mode !== 'duel-race';
    $('#btn-menu').hidden = mode === 'duel-race';
    $('#btn-hud-exit').hidden = mode !== 'duel-race';
    const fb = $('#face-btn'); if (fb) fb.disabled = (mode === 'duel-race');
    if (inGame) queueLayout();
  }

  function setThemeChoice(theme) {
    prefs.theme = theme; savePrefs(); applyTheme();
  }
  function syncSettingsUI() {
    $('#opt-sound').checked = !!prefs.sound;
    $('#opt-haptics').checked = !!prefs.haptics;
    $('#opt-noguess').checked = !!prefs.noGuess;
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

  function showSoloResult(info) {
    const g = state.g; if (!g) return;
    const lv = E.LEVELS[g.level];
    const badge = $('#res-badge'), title = $('#res-title'), sub = $('#res-sub');
    if (info.won) {
      badge.className = 'res-badge win'; badge.innerHTML = ICON.trophy;
      title.textContent = '¡Campo despejado!';
      sub.textContent = 'Has despejado el campo de ' + lv.name + ' en ' + fmtTime(info.elapsed) + '.';
      $('#res-record').hidden = !info.record;
    } else {
      badge.className = 'res-badge lose'; badge.innerHTML = ICON.mineBig;
      title.textContent = '¡BOOM!';
      sub.textContent = 'Una mina te ha parado en ' + lv.name + '. Respira y vuelve a intentarlo.';
      $('#res-record').hidden = true;
    }
    $('#res-time').textContent = fmtTime(info.elapsed);
    $('#res-best').textContent = info.best == null ? '—' : fmtTime(info.best);
    openOverlay('ov-result');
  }

  /* ============================================================
     Juego individual (solo)
     ============================================================ */
  function newSoloGame(level) {
    level = level || state.level;
    if (!E.LEVELS[level]) level = 'beginner';
    state.resultToken++;
    closeOverlay('ov-result', true);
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
    closeOverlay('ov-result', true);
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
        if (state.mode === 'duel-race') saveDuelSession(); else saveSoloGame();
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
        if (state.mode === 'duel-race') { saveDuelSession(); duelQueueProgress(); } else saveSoloGame();
        break;
      case 'won':
        if (ctx.wasReady) onFirstReveal();
        paintRevealed(res.cells, true);
        handleWin(res);
        break;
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
    setTimeout(() => { if (state.resultToken === token && state.g === g) showSoloResult({ won: true, record: record, elapsed: elapsed, best: st.best }); }, 520);
  }

  function handleLoss(res) {
    const g = state.g;
    const isDuel = state.mode === 'duel-race' && !!state.race;
    const ex = state.cellEls[res.exploded];
    if (ex) { ex.className = 'cell exploded'; ex.innerHTML = ICON.mine; ex.style.removeProperty('--d'); ex.setAttribute('aria-label', 'Mina'); }
    const totalMines = res.mines.length;
    const step = totalMines > 60 ? 10 : 38;
    res.mines.forEach((idx, k) => {
      const el = state.cellEls[idx]; if (!el) return;
      el.className = 'cell mine-shown';
      el.innerHTML = ICON.mine;
      el.style.setProperty('--d', (60 + Math.min(k, 1400 / step) * step) + 'ms');
      el.setAttribute('aria-label', 'Mina');
    });
    res.wrongFlags.forEach((idx, k) => {
      const el = state.cellEls[idx]; if (!el) return;
      el.className = 'cell wrong-flag';
      el.innerHTML = ICON.wrongFlag;
      el.style.setProperty('--d', (80 + Math.min(k, 12) * 40) + 'ms');
      el.setAttribute('aria-label', 'Bandera incorrecta');
    });
    const board = $('#board');
    board.classList.remove('shake'); void board.offsetWidth; board.classList.add('shake');
    hideCoach(true);
    setFace('dead');
    if (isDuel) {
      Sound.lose(); buzz([45, 50, 95]);
      duelLocalFinish('lost');
      return;
    }
    const elapsed = finalizeSoloTimer();
    g.elapsed = elapsed;
    updateHud(true);
    const st = stats[g.level];
    st.played++; st.streak = 0; saveStats();
    delete savedGames[g.level]; saveGames();
    Sound.lose(); buzz([45, 50, 95]);
    const token = ++state.resultToken;
    setTimeout(() => { if (state.resultToken === token && state.g === g) showSoloResult({ won: false, elapsed: elapsed, best: st.best }); }, 1250);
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
    const res = E.tapCell(g, idx, !!prefs.flagMode);
    handleResult(res, { wasReady: wasReady });
  }

  /* ============================================================
     Entrada táctil / ratón / teclado
     ============================================================ */
  const press = { active: false, idx: -1, pid: null, x: 0, y: 0, timer: null, fired: false, el: null };
  let lastPointerType = 'mouse';

  function cancelPress() {
    if (!press.active) return;
    clearTimeout(press.timer);
    if (press.el) press.el.classList.remove('pressing');
    press.active = false; press.idx = -1; press.pid = null; press.timer = null;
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
    const hidden = !g.revealed[idx];
    if (!hidden) return;
    setFace('nervous');
    // Pulsación larga = bandera (solo en modo revelar; en modo bandera el toque ya marca)
    if (!prefs.flagMode && e.pointerType !== 'mouse') {
      el.classList.add('pressing');
      press.timer = setTimeout(() => {
        if (!press.active || press.idx !== idx) return;
        press.timer = null; press.fired = true;
        el.classList.remove('pressing');
        if (!canInteract()) return;
        const res = E.toggleFlag(state.g, idx);
        handleResult(res, {});
        restoreFace();
        press.pid = -1;
      }, LONG_PRESS_MS);
    }
  }
  function onPointerMove(e) {
    if (!press.active || e.pointerId !== press.pid) return;
    if (Math.abs(e.clientX - press.x) > 12 || Math.abs(e.clientY - press.y) > 12) cancelPress();
  }
  function onPointerUp(e) {
    if (!press.active || e.pointerId !== press.pid) return;
    const idx = press.idx, fired = press.fired, el = press.el;
    clearTimeout(press.timer);
    if (el) el.classList.remove('pressing');
    press.active = false; press.idx = -1; press.pid = null; press.timer = null;
    if (!fired) tapIndex(idx);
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
  const CLOUD_URL = 'wss://broker.emqx.io:8084/mqtt';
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

  /* ---------- conexión MQTT ---------- */
  const cloud = { client: null, connecting: null, queue: [], handlers: new Map() };

  function cloudConnect() {
    if (cloud.client && cloud.client.connected) return Promise.resolve(cloud.client);
    if (cloud.connecting) return cloud.connecting;
    cloud.connecting = new Promise((resolve, reject) => {
      const m = window.mqtt;
      if (!m || typeof m.connect !== 'function') {
        cloud.connecting = null;
        reject(new Error('No se pudo cargar el módulo del duelo online.'));
        return;
      }
      let client;
      try {
        client = m.connect(CLOUD_URL, {
          clientId: 'bm_' + randId().slice(0, 18),
          clean: true, protocolVersion: 5, keepalive: 25, reconnectPeriod: 1400, connectTimeout: 8000, resubscribe: false,
        });
      } catch (e) {
        cloud.connecting = null;
        reject(netErr());
        return;
      }
      cloud.client = client;
      let settled = false;
      const timer = setTimeout(() => fail(netErr()), 9500);
      function fail(err) {
        if (settled) return;
        settled = true; clearTimeout(timer);
        cloud.connecting = null;
        if (cloud.client === client) cloud.client = null;
        try { client.end(true); } catch (e) {}
        reject(err || netErr());
      }
      client.on('connect', () => {
        const first = !settled;
        if (first) { settled = true; clearTimeout(timer); cloud.connecting = null; }
        cloud.client = client;
        cloudResubscribe();
        cloudFlushQueue();
        if (first) resolve(client); else onCloudBack();
      });
      client.on('message', (topic, payload) => cloudDispatch(topic, payload));
      client.on('close', () => { if (cloud.client === client) onCloudDown(); });
      client.on('offline', () => { if (cloud.client === client) onCloudDown(); });
      client.on('error', () => { if (!settled) fail(netErr()); });
    });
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
  function cloudDispatch(topic, payload) {
    const set = cloud.handlers.get(topic); if (!set || !set.size) return;
    let text = '';
    try { text = payload ? payload.toString('utf8') : ''; } catch (e) { return; }
    if (!text) return;
    let msg; try { msg = JSON.parse(text); } catch (e) { return; }
    Array.from(set).forEach((fn) => { try { fn(msg); } catch (e) {} });
  }
  function cloudSubscribe(topic, fn) {
    let set = cloud.handlers.get(topic);
    const isNew = !set;
    if (!set) { set = new Set(); cloud.handlers.set(topic, set); }
    set.add(fn);
    const c = cloud.client;
    if (isNew && c && c.connected) { try { c.subscribe(topic, { qos: 1 }); } catch (e) {} }
  }
  function cloudUnsubscribe(topic, fn) {
    const set = cloud.handlers.get(topic); if (!set) return;
    if (fn) set.delete(fn); else set.clear();
    if (!set.size) {
      cloud.handlers.delete(topic);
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
        if (retain && qos > 0) pubOpts.properties = { messageExpiryInterval: CLOUD_RETAIN_TTL };
        try { c.publish(topic, payload, pubOpts, (err) => fin(!err)); } catch (e) { fin(false); }
        setTimeout(() => fin(true), 1200);
      });
    }
    cloudQueue(entry);
    return Promise.resolve(false);
  }
  function cloudClose() {
    const c = cloud.client;
    cloud.client = null; cloud.connecting = null; cloud.queue = []; cloud.handlers.clear();
    if (c) { try { c.end(!!c.connected ? false : true); } catch (e) {} }
  }
  function onCloudDown() {
    duel.offline = true;
    if (!duel.code) return;
    if (state.mode === 'duel-race') setRaceNote('Sin conexión… reintentando');
  }
  function onCloudBack() {
    duel.offline = false;
    if (!duel.code || !duel.room) return;
    if (state.mode === 'duel-race') setRaceNote(null);
    if (duel.role === 'host') hostPublish(); else guestPing();
  }

  /* ---------- modelo de sala (anfitrión) ---------- */
  function newProgress() { return { revealed: 0, alive: true, finished: false, result: null, time: null }; }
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
      progress: room.progress, winner: room.winner, reason: room.reason,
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
      const code = makeCode(), topic = stTopic(code);
      let taken = false;
      const probe = () => { taken = true; };
      cloudSubscribe(topic, probe);
      await sleep(480 + attempt * 70);
      cloudUnsubscribe(topic, probe);
      if (!taken) return code;
    }
    return makeCode();
  }

  async function hostCreateRoom(name) {
    const level = E.LEVELS[prefs.duelLevel] ? prefs.duelLevel : 'beginner';
    await cloudConnectRetry();
    const code = await hostPickCode();
    if (!cloud.client || !cloud.client.connected) throw netErr();
    const board = E.createRaceBoard(level, { noGuess: prefs.noGuess });
    const now = Date.now();
    const room = {
      code: code, level: level, board: board, round: 1, rev: 1,
      status: 'lobby', startAt: 0, createdAt: now, updatedAt: now,
      host: { id: randId(), name: name },
      guest: null,
      progress: { host: newProgress(), guest: newProgress() },
      winner: null, reason: null, rematchRequest: false,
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
    pr.finished = true; pr.result = result;
    pr.time = Math.max(0, Math.min(359999, t));
    pr.revealed = Math.max(pr.revealed, Math.max(0, Math.min(total, Math.floor(rev))));
    pr.alive = result !== 'lost';
    const other = otherRole(role);
    if (result === 'won') { room.winner = role; room.reason = 'cleared'; }
    else { room.winner = room.guest ? other : null; room.reason = 'mine'; }
    room.status = 'finished';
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
    const data = { code: duel.code, playerId: duel.playerId, role: duel.role, name: duel.name, round: duel.race ? duel.race.round : null, saved: null };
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
    $('#room-level-chip').textContent = lv.name + ' · ' + lv.mines + ' minas';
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
      showDuelResult(room);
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
      subEl.textContent = count === 3 ? 'Mismo campo para los dos' : (count === 2 ? 'Sin adivinar · gana quien lo despeje antes' : '¡Prepárate!');
      Sound.tick(); buzz(12);
    }
  }

  function beginDuelRace(room) {
    stopCountdown();
    if (duel.overlayOpen) { closeOverlay('ov-duel-result', true); duel.overlayOpen = false; }
    let g = null, openingCells = null;
    const saved = readDuelSaved(room.code, room.round, duel.playerId);
    if (saved) {
      const cand = E.deserialize(saved);
      if (cand && cand.level === room.level) g = cand;
    }
    if (!g) {
      const started = E.startBoard(room.level, room.board);
      if (!started) { toast('No se pudo cargar el tablero del duelo.'); return; }
      g = started.game; openingCells = started.cells;
    }
    const baseCount = g.revealedCount;
    state.g = g;
    state.level = room.level;
    state.resultToken++;
    duel.race = {
      round: room.round, startAt: room.startAt, phase: 'wait', finishedLocal: false,
      totalSafe: room.totalSafe, baseCount: baseCount, openingCells: openingCells, frozenAt: null,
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
    duel.race = { round: room.round, startAt: room.startAt, phase: 'done', finishedLocal: false, totalSafe: room.totalSafe, baseCount: started.cells.length, openingCells: null, frozenAt: serverNow() };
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
    updateDuelStrip(room, null, null);
    if (room.status === 'finished') {
      r.phase = 'done';
      if (r.frozenAt == null) r.frozenAt = serverNow();
      stopCountdown();
      setRaceNote(null);
      updateClock();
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
    const payload = { result: result, time: time, revealed: g.revealedCount };
    saveDuelSession();
    if (duel.role === 'host') { hostApplyFinish('host', payload); return; }
    if (duel.role !== 'guest' || !duel.code || !duel.playerId) return;
    const code = duel.code, pid = duel.playerId, round = r.round;
    const sendFinish = () => cloudPublish(evTopic(code), { type: 'finish', from: 'guest', pid: pid, result: payload.result, time: payload.time, revealed: payload.revealed }, { qos: 1 });
    sendFinish();
    if (duel.finishTimer) clearInterval(duel.finishTimer);
    duel.finishTries = 0;
    duel.finishTimer = setInterval(() => {
      if (!duel.code || duel.code !== code || !duel.race || duel.race.round !== round) { clearInterval(duel.finishTimer); duel.finishTimer = null; return; }
      if (duel.room && duel.room.status === 'finished' && duel.room.round === round) { clearInterval(duel.finishTimer); duel.finishTimer = null; return; }
      duel.finishTries++;
      if (duel.finishTries === 2) setRaceNote('No se pudo enviar el resultado. Reintentando…');
      sendFinish();
    }, 1700);
  }

  function showDuelResult(room) {
    duel.overlayOpen = true;
    const me = duel.role, rival = otherRole(me);
    const nameOf = (role) => role === 'host' ? room.host.name : (room.guest ? room.guest.name : 'Rival');
    const iWon = room.winner === me;
    const badge = $('#dres-badge');
    badge.className = 'res-badge ' + (iWon ? 'win' : 'lose');
    badge.innerHTML = iWon ? ICON.trophy : ICON.mineBig;
    const title = $('#dres-title'), sub = $('#dres-sub');
    if (iWon) {
      title.textContent = '¡Ganaste!';
      sub.textContent = room.reason === 'mine'
        ? nameOf(rival) + ' pisó una mina. El campo era tuyo.'
        : 'Has despejado el mismo campo antes que ' + nameOf(rival) + '.';
    } else {
      title.textContent = '¡Ganó ' + nameOf(rival) + '!';
      sub.textContent = room.reason === 'mine'
        ? 'Una mina te ha frenado. La próxima es tuya.'
        : nameOf(rival) + ' ha despejado el campo antes. Pide la revancha.';
    }
    const rowsEl = $('#dres-rows');
    rowsEl.innerHTML = '';
    const baseFloor = (duel.race && duel.race.round === room.round) ? duel.race.baseCount : 0;
    [[me, room.progress[me] || {}, iWon], [rival, room.progress[rival] || {}, !iWon]].forEach(([role, pr, isWin]) => {
      const pct = pctOf(Math.max(baseFloor, pr.revealed || 0), room.totalSafe);
      const row = document.createElement('div');
      row.className = 'dres-row role-' + role + (isWin ? ' is-winner' : '');
      const meta = pr.result === 'won'
        ? '<b>' + fmtTime(pr.time || 0) + '</b><span>campo despejado</span>'
        : pr.result === 'lost'
          ? '<b>' + pct + '%</b><span>pisó una mina</span>'
          : '<b>' + pct + '%</b><span>despejado</span>';
      row.innerHTML = '<i class="dot ' + (role === 'host' ? 'dot-host' : 'dot-guest') + '"></i>' +
        '<div class="dres-who"><strong></strong><span>' + (role === me ? 'Tú' : 'Rival') + '</span></div>' +
        '<div class="dres-meta">' + meta + '</div>';
      row.querySelector('strong').textContent = nameOf(role);
      rowsEl.appendChild(row);
    });
    const primary = $('#dres-primary'), hint = $('#dres-hint');
    hint.hidden = true; primary.disabled = false; primary.dataset.action = ''; primary.dataset.html = '';
    if (duel.role === 'host') {
      primary.innerHTML = 'Revancha';
      primary.dataset.action = 'rematch';
      if (room.rematchRequest) {
        hint.textContent = 'A ' + nameOf('guest') + ' le apetece la revancha. Pulsa para empezar.';
        hint.hidden = false;
      }
    } else if (room.rematchRequest) {
      primary.textContent = 'Revancha pedida';
      primary.disabled = true;
      hint.textContent = 'Esperando a que ' + nameOf('host') + ' inicie la revancha…';
      hint.hidden = false;
    } else {
      primary.textContent = 'Pedir revancha';
      primary.dataset.action = 'request';
    }
    openOverlay('ov-duel-result');
  }

  function requestRematch() {
    const btn = $('#dres-primary'); if (btn.disabled) return;
    if (duel.role !== 'guest' || !duel.code) return;
    btn.disabled = true; btn.textContent = 'Revancha pedida';
    const hostName = duel.room && duel.room.host ? duel.room.host.name : 'tu rival';
    const hint = $('#dres-hint'); if (hint) { hint.textContent = 'Esperando a que ' + hostName + ' inicie la revancha…'; hint.hidden = false; }
    cloudPublish(evTopic(duel.code), { type: 'rematch-request', from: 'guest', pid: duel.playerId }, { qos: 1 });
  }
  function hostRematch() {
    const btn = $('#dres-primary'); if (btn.disabled || !duel.room) return;
    const room = duel.hostRoom;
    if (duel.role !== 'host' || !room) return;
    if (!room.guest) { toast('Tu rival ya no está en la sala.'); return; }
    btn.disabled = true;
    try {
      const board = E.createRaceBoard(room.level, { noGuess: prefs.noGuess });
      room.board = board; room.round++; resetRound(room);
      room.status = 'countdown'; room.startAt = Date.now() + 3800;
      bumpHost();
      duel.race = null; state.race = null;
      hostCommit();
    } catch (e) {
      toast('No se pudo iniciar la revancha.');
      btn.disabled = false;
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
      ? { result: 'lost', time: Math.min(359999, duelElapsed()), revealed: state.g ? state.g.revealedCount : 0 }
      : null;
    const role = duel.role, code = duel.code, pid = duel.playerId;
    if (finish && role === 'host') hostApplyFinish('host', finish);
    else if (finish && role === 'guest' && code) cloudPublish(evTopic(code), { type: 'finish', from: 'guest', pid: pid, result: 'lost', time: finish.time, revealed: finish.revealed }, { qos: 1 });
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
     Eventos
     ============================================================ */
  function bindEvents() {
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
    $('#btn-hud-exit').addEventListener('click', exitRace);
    $('#flag-mode').addEventListener('click', () => {
      prefs.flagMode = !prefs.flagMode; savePrefs();
      updateFlagBtn(); Sound.click(); buzz(10);
    });
    $('#face-btn').addEventListener('click', () => {
      if (state.mode === 'duel-race') return;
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
      ov.addEventListener('click', (e) => {
        if (e.target !== ov) return;
        if (ov.id === 'ov-duel-result') return;
        closeOverlay(ov.id);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlayStack.length) {
        const id = overlayStack[overlayStack.length - 1];
        if (id !== 'ov-duel-result') closeOverlay(id);
      }
    });
    $('#res-close').addEventListener('click', () => closeOverlay('ov-result'));
    $('#res-view').addEventListener('click', () => closeOverlay('ov-result'));
    $('#res-again').addEventListener('click', () => { Sound.click(); newSoloGame(state.level); });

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

    // duelo: lobby
    $('#duel-levels').addEventListener('click', (e) => {
      const b = e.target.closest ? e.target.closest('.level-opt') : null;
      if (!b || !E.LEVELS[b.dataset.level]) return;
      prefs.duelLevel = b.dataset.level; savePrefs(); renderDuelLevels(); Sound.click();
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

    // duelo: sala de espera, carrera y resultado
    $('#btn-lobby-back').addEventListener('click', goSolo);
    $('#btn-start').addEventListener('click', startDuel);
    $('#btn-leave-wait').addEventListener('click', async () => { await leaveRoom(); showDuelLobby(); });
    $('#dres-primary').addEventListener('click', () => {
      const action = $('#dres-primary').dataset.action;
      if (action === 'rematch') hostRematch();
      else if (action === 'request') requestRematch();
    });
    $('#dres-leave').addEventListener('click', async () => { await leaveRoom(); showDuelLobby(); });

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
    loadSoloLevel(state.level);
  }

  // Gancho de depuración solo con ?debug en la URL (para pruebas automatizadas)
  if (/[?&]debug\b/.test(location.search)) {
    window.__bm = {
      state: state, duel: duel, prefs: prefs, stats: stats, E: E, cloud: cloud,
      newSoloGame: newSoloGame, loadSoloLevel: loadSoloLevel, tapIndex: tapIndex, handleResult: handleResult,
      buildBoard: buildBoard, updateHud: updateHud, updateClock: updateClock, applyRoom: applyRoom, showDuelLobby: showDuelLobby,
      enterDuelWait: enterDuelWait, leaveRoom: leaveRoom, handleRoomGone: handleRoomGone, tryResumeDuel: tryResumeDuel,
      layoutBoard: layoutBoard, paintCell: paintCell, paintRevealed: paintRevealed, openMenu: openMenu, closeOverlay: closeOverlay,
    };
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => { try { navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {}); } catch (e) {} });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
