/* Buscaminas engine: pure game logic, no DOM. Works in browser (window.MineEngine) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MineEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Escalera suave de dificultad, toda en vertical y con celdas cómodas en el móvil (≥ 20 px).
  // Minas: 10 → 40 → 62 → 86 → 110 ·  Casillas: 81 → 256 → 352 → 468 → 540
  const LEVELS = {
    beginner: { key: 'beginner', name: 'Principiante', rows: 9, cols: 9, mines: 10 },
    intermediate: { key: 'intermediate', name: 'Intermedio', rows: 16, cols: 16, mines: 40 },
    advanced: { key: 'advanced', name: 'Avanzado', rows: 22, cols: 16, mines: 62 },
    expert: { key: 'expert', name: 'Experto', rows: 26, cols: 18, mines: 86 },
    master: { key: 'master', name: 'Maestro', rows: 30, cols: 18, mines: 110 },
  };
  const LEVEL_ORDER = ['beginner', 'intermediate', 'advanced', 'expert', 'master'];

  const now = (typeof performance !== 'undefined' && performance.now) ? function () { return performance.now(); } : function () { return Date.now(); };

  /* ---------- topology cache ---------- */
  const topoCache = new Map();
  function topology(rows, cols) {
    const key = rows + 'x' + cols;
    let t = topoCache.get(key);
    if (t) return t;
    const n = rows * cols;
    const nb = new Array(n);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const list = [];
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const rr = r + dr, cc = c + dc;
            if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) list.push(rr * cols + cc);
          }
        }
        nb[i] = list;
      }
    }
    t = { n, nb };
    topoCache.set(key, t);
    return t;
  }

  /* ---------- game state ---------- */
  function createGame(levelKey, opts) {
    const lv = LEVELS[levelKey] || LEVELS.beginner;
    const n = lv.rows * lv.cols;
    return {
      level: lv.key,
      rows: lv.rows,
      cols: lv.cols,
      mines: lv.mines,
      noGuess: !!(opts && opts.noGuess),
      mine: new Uint8Array(n),
      adj: new Uint8Array(n),
      revealed: new Uint8Array(n),
      flagged: new Uint8Array(n),
      flags: 0,
      revealedCount: 0,
      status: 'ready', // ready | playing | won | lost
      elapsed: 0,
      exploded: -1,
      guessFallback: false,
      opening: -1,          // apertura segura del tablero compartido (duelo)
      openingPending: false, // true si la apertura está tapada y se abrirá con el primer destape
      forgiving: !!(opts && opts.forgiving), // minas con penitencia (+30 s) en vez de derrota inmediata
    };
  }

  function computeAdj(g) {
    const t = topology(g.rows, g.cols);
    g.adj.fill(0);
    const nb = t.nb;
    for (let i = 0; i < t.n; i++) {
      if (!g.mine[i]) continue;
      const list = nb[i];
      for (let k = 0; k < list.length; k++) g.adj[list[k]]++;
    }
  }

  function fillRandom(g, firstIdx, rand) {
    rand = rand || Math.random;
    const t = topology(g.rows, g.cols);
    const n = t.n;
    const blocked = new Uint8Array(n);
    blocked[firstIdx] = 1;
    const around = t.nb[firstIdx];
    for (let k = 0; k < around.length; k++) blocked[around[k]] = 1;
    const cands = [];
    for (let i = 0; i < n; i++) if (!blocked[i]) cands.push(i);
    g.mine.fill(0);
    const total = cands.length;
    for (let k = 0; k < g.mines; k++) {
      const j = k + Math.floor(rand() * (total - k));
      const tmp = cands[k]; cands[k] = cands[j]; cands[j] = tmp;
      g.mine[cands[k]] = 1;
    }
    computeAdj(g);
  }

  /* ---------- logic solver (used to guarantee guess-free boards) ---------- */
  // Returns true if the board can be fully cleared from the opening by sound deductions only.
  function isSolvable(rows, cols, mines, mine, adj, firstIdx) {
    const t = topology(rows, cols);
    const n = t.n, nb = t.nb;
    const revealed = new Uint8Array(n);
    const flagged = new Uint8Array(n);
    let revCount = 0, flagCount = 0;

    function revealFlood(seed) {
      const stack = [seed];
      while (stack.length) {
        const i = stack.pop();
        if (revealed[i] || flagged[i]) continue;
        revealed[i] = 1; revCount++;
        if (adj[i] === 0) {
          const list = nb[i];
          for (let k = 0; k < list.length; k++) {
            const j = list[k];
            if (!revealed[j] && !flagged[j]) stack.push(j);
          }
        }
      }
    }
    function markAll(list) {
      let changed = false;
      for (let k = 0; k < list.length; k++) {
        const j = list[k];
        if (!revealed[j] && !flagged[j]) { flagged[j] = 1; flagCount++; changed = true; }
      }
      return changed;
    }
    function revealAll(list) {
      let changed = false;
      for (let k = 0; k < list.length; k++) {
        const j = list[k];
        if (!revealed[j] && !flagged[j]) { revealFlood(j); changed = true; }
      }
      return changed;
    }

    revealFlood(firstIdx);
    const target = n - mines;
    if (revCount >= target) return true;

    let guard = 0;
    while (revCount < target && guard++ < n * 4) {
      let progress = false;

      // 1) single-cell rules on every revealed clue
      for (let i = 0; i < n; i++) {
        if (!revealed[i] || adj[i] === 0) continue;
        let fl = 0;
        const unk = [];
        const list = nb[i];
        for (let k = 0; k < list.length; k++) {
          const j = list[k];
          if (flagged[j]) fl++;
          else if (!revealed[j]) unk.push(j);
        }
        const ulen = unk.length;
        if (ulen === 0) continue;
        const rem = adj[i] - fl;
        if (rem === 0) {
          for (let k = 0; k < ulen; k++) revealFlood(unk[k]);
          progress = true;
          break;
        }
        if (rem === ulen) {
          for (let k = 0; k < ulen; k++) { if (!flagged[unk[k]]) { flagged[unk[k]] = 1; flagCount++; } }
          progress = true;
          break;
        }
      }
      if (progress) continue;
      if (revCount >= target) break;

      // 2) global mine-count rules
      if (flagCount === mines) {
        let changed = false;
        for (let i = 0; i < n; i++) if (!revealed[i] && !flagged[i]) { revealFlood(i); changed = true; }
        if (changed) continue;
      }
      if (flagCount + (n - revCount - flagCount) === mines) {
        // every unknown cell is a mine (cannot happen on a valid board before clearing, kept for safety)
        let changed = false;
        for (let i = 0; i < n; i++) if (!revealed[i] && !flagged[i]) { flagged[i] = 1; flagCount++; changed = true; }
        if (changed) continue;
      }

      // 3) subset rule: U(a) subset U(b) => (U(b)\U(a), rem(b)-rem(a))
      const cons = [];
      for (let i = 0; i < n; i++) {
        if (!revealed[i] || adj[i] === 0) continue;
        let fl = 0;
        const unk = [];
        const list = nb[i];
        for (let k = 0; k < list.length; k++) {
          const j = list[k];
          if (flagged[j]) fl++;
          else if (!revealed[j]) unk.push(j);
        }
        const rem = adj[i] - fl;
        if (rem > 0 && rem < unk.length) cons.push({ cells: unk, rem: rem });
      }
      // dedupe identical constraints
      const uniq = [];
      for (let a = 0; a < cons.length; a++) {
        const ca = cons[a];
        let dup = false;
        for (let b = 0; b < uniq.length; b++) {
          const cb = uniq[b];
          if (cb.rem === ca.rem && cb.cells.length === ca.cells.length) {
            let same = true;
            for (let k = 0; k < ca.cells.length; k++) if (cb.cells.indexOf(ca.cells[k]) === -1) { same = false; break; }
            if (same) { dup = true; break; }
          }
        }
        if (!dup) uniq.push(ca);
      }
      outer:
      for (let a = 0; a < uniq.length; a++) {
        const A = uniq[a];
        for (let b = 0; b < uniq.length; b++) {
          if (a === b) continue;
          const B = uniq[b];
          if (A.cells.length >= B.cells.length) continue;
          // is A subset of B?
          let subset = true;
          for (let k = 0; k < A.cells.length; k++) if (B.cells.indexOf(A.cells[k]) === -1) { subset = false; break; }
          if (!subset) continue;
          const diff = [];
          for (let k = 0; k < B.cells.length; k++) if (A.cells.indexOf(B.cells[k]) === -1) diff.push(B.cells[k]);
          const newRem = B.rem - A.rem;
          if (newRem === 0) { revealAll(diff); progress = true; break outer; }
          if (newRem === diff.length) { markAll(diff); progress = true; break outer; }
        }
      }
      if (!progress) break; // stuck: would require a guess
    }
    return revCount >= target;
  }

  const NO_GUESS_BUDGET_MS = { beginner: 45, intermediate: 70, advanced: 75, expert: 85, master: 110 };
  const NO_GUESS_MAX_ATTEMPTS = { beginner: 160, intermediate: 260, advanced: 300, expert: 380, master: 460 };
  const NO_GUESS_MIN_ATTEMPTS = { beginner: 10, intermediate: 10, advanced: 12, expert: 12, master: 14 };

  function generateNoGuess(g, firstIdx) {
    const budget = NO_GUESS_BUDGET_MS[g.level] || 80;
    const maxAttempts = NO_GUESS_MAX_ATTEMPTS[g.level] || 200;
    const minAttempts = NO_GUESS_MIN_ATTEMPTS[g.level] || 8;
    const t0 = now();
    for (let a = 0; a < maxAttempts; a++) {
      fillRandom(g, firstIdx);
      if (isSolvable(g.rows, g.cols, g.mines, g.mine, g.adj, firstIdx)) return true;
      if (a + 1 >= minAttempts && now() - t0 > budget) break;
    }
    return false;
  }

  function placeMines(g, firstIdx) {
    if (g.status !== 'ready') return false;
    let ok = false;
    if (g.noGuess) ok = generateNoGuess(g, firstIdx);
    if (!ok) { fillRandom(g, firstIdx); g.guessFallback = g.noGuess; }
    else g.guessFallback = false;
    g.status = 'playing';
    return true;
  }

  /* ---------- actions ---------- */
  function toggleFlag(g, idx) {
    if (g.status === 'won' || g.status === 'lost') return { kind: 'none' };
    if (idx < 0 || idx >= g.rows * g.cols) return { kind: 'none' };
    if (g.revealed[idx]) return { kind: 'none' };
    if (g.flagged[idx]) { g.flagged[idx] = 0; g.flags--; return { kind: 'unflag', idx: idx }; }
    g.flagged[idx] = 1; g.flags++; return { kind: 'flag', idx: idx };
  }

  function flood(g, seeds) {
    const t = topology(g.rows, g.cols);
    const depth = new Int16Array(t.n).fill(-1);
    const queue = [];
    for (let k = 0; k < seeds.length; k++) {
      const s = seeds[k];
      if (g.revealed[s] || g.flagged[s] || g.mine[s]) continue;
      if (depth[s] === -1) { depth[s] = 0; queue.push(s); }
    }
    const cells = [];
    let qi = 0;
    while (qi < queue.length) {
      const i = queue[qi++];
      if (g.revealed[i] || g.flagged[i]) continue;
      g.revealed[i] = 1; g.revealedCount++;
      cells.push({ idx: i, depth: depth[i] });
      if (g.adj[i] === 0) {
        const list = t.nb[i];
        for (let k = 0; k < list.length; k++) {
          const j = list[k];
          if (!g.revealed[j] && !g.flagged[j] && depth[j] === -1) { depth[j] = depth[i] + 1; queue.push(j); }
        }
      }
    }
    return cells;
  }

  function makeLoss(g, explodedIdx) {
    g.status = 'lost';
    g.exploded = explodedIdx;
    const mines = [], wrongFlags = [];
    const n = g.rows * g.cols;
    for (let i = 0; i < n; i++) {
      if (g.mine[i] && !g.flagged[i] && i !== explodedIdx) mines.push(i);
      else if (!g.mine[i] && g.flagged[i]) wrongFlags.push(i);
    }
    return { kind: 'lost', exploded: explodedIdx, mines: mines, wrongFlags: wrongFlags, cells: [] };
  }

  function makeWin(g, cells) {
    g.status = 'won';
    const n = g.rows * g.cols;
    const autoFlagged = [];
    for (let i = 0; i < n; i++) {
      if (g.mine[i] && !g.flagged[i]) { g.flagged[i] = 1; g.flags++; autoFlagged.push(i); }
    }
    return { kind: 'won', cells: cells || [], autoFlagged: autoFlagged };
  }

  function isCleared(g) {
    return g.revealedCount === g.rows * g.cols - g.mines;
  }

  function chord(g, idx) {
    if (g.status !== 'playing') return { kind: 'none' };
    if (!g.revealed[idx] || g.adj[idx] === 0) return { kind: 'none' };
    const t = topology(g.rows, g.cols);
    const list = t.nb[idx];
    let fl = 0;
    const targets = [];
    for (let k = 0; k < list.length; k++) {
      const j = list[k];
      if (g.flagged[j]) fl++;
      else if (!g.revealed[j]) targets.push(j);
    }
    if (targets.length === 0) return { kind: 'none' };
    if (fl !== g.adj[idx]) return { kind: 'none', mismatch: true, idx: idx };
    if (g.forgiving) {
      const mines = [];
      for (let k = 0; k < targets.length; k++) if (g.mine[targets[k]]) mines.push(targets[k]);
      if (mines.length) {
        for (let k = 0; k < mines.length; k++) {
          const j = mines[k];
          if (!g.flagged[j]) { g.flagged[j] = 1; g.flags++; }
        }
        return { kind: 'penalty', idx: mines[0], cells: mines.map((j) => ({ idx: j, depth: 0 })), penalty: 30, chord: true };
      }
    } else {
      for (let k = 0; k < targets.length; k++) if (g.mine[targets[k]]) return makeLoss(g, targets[k]);
    }
    const cells = flood(g, targets);
    if (isCleared(g)) return makeWin(g, cells);
    return { kind: 'reveal', cells: cells, chord: true };
  }

  function tapCell(g, idx, flagMode) {
    if (g.status === 'won' || g.status === 'lost') return { kind: 'none' };
    const n = g.rows * g.cols;
    if (idx < 0 || idx >= n) return { kind: 'none' };
    if (g.revealed[idx]) {
      if (g.adj[idx] > 0) return chord(g, idx);
      return { kind: 'none' };
    }
    if (flagMode) return toggleFlag(g, idx);
    if (g.openingPending) {
      // Apertura tapada: el primer destape abre la zona segura común, toque donde toque.
      g.openingPending = false;
      if (g.opening >= 0 && g.opening < n) {
        if (g.flagged[g.opening]) { g.flagged[g.opening] = 0; g.flags--; }
        const cells = flood(g, [g.opening]);
        if (isCleared(g)) return makeWin(g, cells);
        return { kind: 'reveal', cells: cells, opening: true };
      }
    }
    if (g.flagged[idx]) return { kind: 'blocked', idx: idx };
    if (g.status === 'ready') placeMines(g, idx);
    if (g.mine[idx]) {
      if (g.forgiving) {
        if (!g.flagged[idx]) { g.flagged[idx] = 1; g.flags++; }
        return { kind: 'penalty', idx: idx, cells: [], penalty: 30 };
      }
      return makeLoss(g, idx);
    }
    const cells = flood(g, [idx]);
    if (isCleared(g)) return makeWin(g, cells);
    return { kind: 'reveal', cells: cells };
  }

  // Reveal a hidden cell ignoring flags mode (used internally / tests)
  function revealCell(g, idx) {
    return tapCell(g, idx, false);
  }

  /* ---------- shared boards (duel mode) ---------- */
  function createBoard(levelKey, opts) {
    const g = createGame(levelKey, { noGuess: !!(opts && opts.noGuess) });
    const n = g.rows * g.cols;
    let opening = (opts && Number.isInteger(opts.opening)) ? opts.opening : Math.floor(g.rows / 2) * g.cols + Math.floor(g.cols / 2);
    if (opening < 0 || opening >= n) opening = Math.floor(n / 2);
    placeMines(g, opening);
    return {
      level: g.level, rows: g.rows, cols: g.cols, mines: g.mines, opening: opening,
      noGuess: !!g.noGuess, fallback: !!g.guessFallback,
      hideOpening: !!(opts && opts.hideOpening),
      forgiving: !!(opts && opts.forgiving),
      mine: Array.from(g.mine), adj: Array.from(g.adj),
    };
  }

  // Duel board generator: random opening whose automatic flood is neither too small nor huge,
  // so every round starts with a different, fair opening and plenty of field left to clear.
  // Con opts.hideOpening la apertura existe igual, pero empieza tapada hasta el primer destape.
  function createRaceBoard(levelKey, opts) {
    opts = opts || {};
    const hideOpening = !!opts.hideOpening;
    const forgiving = !!opts.forgiving;
    const lv = LEVELS[levelKey]; if (!lv) return null;
    const n = lv.rows * lv.cols;
    const maxOpenByLevel = { beginner: 28, intermediate: 40, advanced: 48, expert: 56, master: 64 };
    const minOpen = opts.minOpen != null ? opts.minOpen : 9;
    const maxOpen = opts.maxOpen != null ? opts.maxOpen : (maxOpenByLevel[lv.key] || 36);
    const mid = (minOpen + maxOpen) / 2;
    let best = null, bestDist = Infinity;
    const attempts = 18;
    for (let a = 0; a < attempts; a++) {
      const opening = (a === 0 && Number.isInteger(opts.opening)) ? opts.opening : Math.floor(Math.random() * n);
      const b = createBoard(levelKey, { noGuess: opts.noGuess, opening: opening });
      const st = startBoard(levelKey, b);
      if (!st) continue;
      const size = st.cells.length;
      if (size >= minOpen && size <= maxOpen) { b.hideOpening = hideOpening; b.forgiving = forgiving; return b; }
      const dist = Math.abs(size - mid);
      if (dist < bestDist) { bestDist = dist; best = b; }
    }
    const out = best || createBoard(levelKey, { noGuess: opts.noGuess });
    out.hideOpening = hideOpening;
    out.forgiving = forgiving;
    return out;
  }

  /* ---------- reto diario (tablero determinista a partir de la fecha) ---------- */
  const DAILY_LEVEL = 'intermediate';

  // PRNG con semilla (mulberry32) + hash de cadena: mismo día → mismo tablero en cualquier dispositivo.
  function hashStr(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Casillas que abre el primer clic (zona 3×3 + expansión de ceros).
  function openingRevealSize(g, firstIdx) {
    const t = topology(g.rows, g.cols);
    const seen = new Uint8Array(t.n);
    const stack = [firstIdx];
    let count = 0;
    while (stack.length) {
      const i = stack.pop();
      if (seen[i]) continue;
      seen[i] = 1; count++;
      if (g.adj[i] === 0) {
        const list = t.nb[i];
        for (let k = 0; k < list.length; k++) if (!seen[list[k]]) stack.push(list[k]);
      }
    }
    return count;
  }
  // Generación sin adivinar 100 % determinista: sin límites de tiempo, solo intentos contados.
  function fillNoGuessDeterministic(g, firstIdx, rand, maxAttempts, minOpening, maxOpening) {
    for (let a = 0; a < maxAttempts; a++) {
      fillRandom(g, firstIdx, rand);
      const sz = openingRevealSize(g, firstIdx);
      if (minOpening && sz < minOpening) continue;
      if (maxOpening && sz > maxOpening) continue;
      if (isSolvable(g.rows, g.cols, g.mines, g.mine, g.adj, firstIdx)) return { ok: true, attempts: a + 1 };
    }
    return { ok: false, attempts: maxAttempts };
  }
  // Tablero del reto diario: apertura fija en el centro, minas y adyacencias derivadas de dayKey.
  function createDailyBoard(dayKey, opts) {
    opts = opts || {};
    const lv = LEVELS[opts.level] || LEVELS[DAILY_LEVEL];
    const key = String(dayKey == null ? '' : dayKey);
    const rand = mulberry32(hashStr('buscaminas-daily-v1|' + key + '|' + lv.key));
    const g = createGame(lv.key, { noGuess: true });
    const opening = Math.floor(lv.rows / 2) * lv.cols + Math.floor(lv.cols / 2);
    const minOpening = opts.minOpening == null ? 8 : opts.minOpening;
    const maxOpening = opts.maxOpening == null ? 64 : opts.maxOpening;
    const res = fillNoGuessDeterministic(g, opening, rand, opts.maxAttempts || 500, minOpening, maxOpening);
    g.status = 'playing';
    return {
      level: lv.key, day: key, rows: lv.rows, cols: lv.cols, mines: lv.mines, opening: opening,
      noGuess: true, solvable: res.ok, attempts: res.attempts,
      mine: Array.from(g.mine), adj: Array.from(g.adj),
    };
  }

  /* ---------- revisión de una jugada: qué se podía deducir ---------- */
  // Desde una posición (casillas descubiertas + banderas; las banderas incorrectas se ignoran),
  // aplica celda única, recuento global y subconjuntos SIN destapar casillas nuevas.
  // Devuelve las jugadas que ya se podían deducir: casillas 100 % seguras y minas que se podían marcar.
  function analyzePosition(rows, cols, mines, mine, adj, revealed, flagged) {
    const t = topology(rows, cols);
    const n = t.n, nb = t.nb;
    const rev = new Uint8Array(n), flg = new Uint8Array(n);
    let revCount = 0, flagCount = 0;
    for (let i = 0; i < n; i++) {
      if (revealed[i]) { rev[i] = 1; revCount++; }
      else if (flagged && flagged[i] && mine[i]) { flg[i] = 1; flagCount++; }
    }
    const safeSet = new Set(), proven = new Set();
    const target = n - mines;

    function clueInfo(i) {
      let fl = 0;
      const unk = [];
      const list = nb[i];
      for (let k = 0; k < list.length; k++) {
        const j = list[k];
        if (flg[j]) fl++;
        else if (!rev[j]) unk.push(j);
      }
      return { fl: fl, unk: unk, rem: adj[i] - fl };
    }
    function markSafe(list) {
      let ch = false;
      for (let k = 0; k < list.length; k++) {
        const j = list[k];
        if (!rev[j] && !flg[j] && !safeSet.has(j)) { safeSet.add(j); ch = true; }
      }
      return ch;
    }
    function markMines(list) {
      let ch = false;
      for (let k = 0; k < list.length; k++) {
        const j = list[k];
        if (!rev[j] && !flg[j]) { flg[j] = 1; flagCount++; proven.add(j); ch = true; }
      }
      return ch;
    }

    let guard = 0, changed = true;
    while (changed && guard++ < 200) {
      changed = false;
      // 1) celda única sobre cada pista descubierta
      for (let i = 0; i < n; i++) {
        if (!rev[i] || adj[i] === 0) continue;
        const c = clueInfo(i);
        if (!c.unk.length) continue;
        if (c.rem === 0) { if (markSafe(c.unk)) changed = true; }
        else if (c.rem === c.unk.length) { if (markMines(c.unk)) changed = true; }
      }
      // 2) recuento global de minas
      if (flagCount === mines) {
        const rest = [];
        for (let i = 0; i < n; i++) if (!rev[i] && !flg[i]) rest.push(i);
        if (markSafe(rest)) changed = true;
      }
      // 3) regla de subconjuntos: U(a) ⊂ U(b) ⇒ (U(b)\U(a), rem(b)-rem(a))
      const cons = [];
      for (let i = 0; i < n; i++) {
        if (!rev[i] || adj[i] === 0) continue;
        const c = clueInfo(i);
        if (c.rem > 0 && c.rem < c.unk.length) cons.push(c);
      }
      for (let a = 0; a < cons.length && !changed; a++) {
        const A = cons[a];
        for (let b = 0; b < cons.length; b++) {
          if (a === b) continue;
          const B = cons[b];
          if (A.unk.length >= B.unk.length) continue;
          let subset = true;
          for (let k = 0; k < A.unk.length; k++) if (B.unk.indexOf(A.unk[k]) === -1) { subset = false; break; }
          if (!subset) continue;
          const diff = [];
          for (let k = 0; k < B.unk.length; k++) if (A.unk.indexOf(B.unk[k]) === -1) diff.push(B.unk[k]);
          const newRem = B.rem - A.rem;
          if (newRem === 0) { if (markSafe(diff)) changed = true; }
          else if (newRem === diff.length) { if (markMines(diff)) changed = true; }
          if (changed) break;
        }
      }
    }
    const solved = revCount + safeSet.size >= target;
    if (solved) {
      // Todas las casillas seguras están descubiertas o demostradas: lo que siga oculto son minas.
      for (let i = 0; i < n; i++) if (!rev[i] && !flg[i] && !safeSet.has(i)) { flg[i] = 1; flagCount++; proven.add(i); }
    }
    return { safe: Array.from(safeSet), mines: Array.from(proven), solved: solved };
  }

  function startBoard(levelKey, board) {
    const lv = LEVELS[levelKey];
    if (!lv || !board || typeof board !== 'object') return null;
    const n = lv.rows * lv.cols;
    if (board.rows !== lv.rows || board.cols !== lv.cols || board.mines !== lv.mines) return null;
    if (!Array.isArray(board.mine) || board.mine.length !== n) return null;
    if (!Array.isArray(board.adj) || board.adj.length !== n) return null;
    let opening = Number.isInteger(board.opening) ? board.opening : Math.floor(lv.rows / 2) * lv.cols + Math.floor(lv.cols / 2);
    if (opening < 0 || opening >= n) opening = Math.floor(n / 2);
    const g = createGame(lv.key, { noGuess: !!board.noGuess, forgiving: !!board.forgiving });
    g.mine.set(board.mine);
    g.adj.set(board.adj);
    if (g.mine[opening]) return null;
    g.status = 'playing';
    g.opening = opening;
    if (board.hideOpening) {
      g.openingPending = true;
      return { game: g, cells: [], opening: opening };
    }
    const cells = flood(g, [opening]);
    return { game: g, cells: cells, opening: opening };
  }

  /* ---------- persistence ---------- */
  function serialize(g) {
    return {
      v: 1,
      level: g.level,
      noGuess: !!g.noGuess,
      status: g.status,
      elapsed: g.elapsed | 0,
      flags: g.flags | 0,
      revealedCount: g.revealedCount | 0,
      exploded: g.exploded | 0,
      guessFallback: !!g.guessFallback,
      opening: g.opening | 0,
      openingPending: !!g.openingPending,
      forgiving: !!g.forgiving,
      mine: Array.from(g.mine),
      adj: Array.from(g.adj),
      revealed: Array.from(g.revealed),
      flagged: Array.from(g.flagged),
    };
  }

  function deserialize(o) {
    if (!o || typeof o !== 'object') return null;
    const lv = LEVELS[o.level];
    if (!lv) return null;
    const n = lv.rows * lv.cols;
    const keys = ['mine', 'adj', 'revealed', 'flagged'];
    for (let k = 0; k < keys.length; k++) {
      const arr = o[keys[k]];
      if (!Array.isArray(arr) || arr.length !== n) return null;
    }
    if (o.status !== 'ready' && o.status !== 'playing') return null;
    const g = createGame(lv.key, { noGuess: !!o.noGuess, forgiving: !!o.forgiving });
    g.status = o.status;
    g.elapsed = Math.max(0, Math.min(359999, o.elapsed | 0));
    g.exploded = -1;
    g.mine.set(o.mine);
    g.adj.set(o.adj);
    g.revealed.set(o.revealed);
    g.flagged.set(o.flagged);
    g.flags = Number(o.flags) | 0;
    g.revealedCount = Number(o.revealedCount) | 0;
    g.guessFallback = !!o.guessFallback;
    g.opening = (Number.isInteger(o.opening) && o.opening >= 0 && o.opening < n) ? o.opening : -1;
    g.openingPending = !!o.openingPending && g.status === 'playing' && g.revealedCount === 0 && g.opening >= 0;
    if (g.status === 'ready') { g.mine.fill(0); g.adj.fill(0); g.flagged.fill(0); g.revealed.fill(0); g.flags = 0; g.revealedCount = 0; g.openingPending = false; }
    return g;
  }

  return {
    LEVELS: LEVELS,
    LEVEL_ORDER: LEVEL_ORDER,
    topology: topology,
    createGame: createGame,
    placeMines: placeMines,
    tapCell: tapCell,
    chord: chord,
    toggleFlag: toggleFlag,
    revealCell: revealCell,
    isSolvable: isSolvable,
    serialize: serialize,
    deserialize: deserialize,
    computeAdj: computeAdj,
    createBoard: createBoard,
    createRaceBoard: createRaceBoard,
    startBoard: startBoard,
    DAILY_LEVEL: DAILY_LEVEL,
    createDailyBoard: createDailyBoard,
    openingRevealSize: openingRevealSize,
    analyzePosition: analyzePosition,
  };
});
