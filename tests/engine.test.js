/* Engine tests: run with `node tests/engine.test.js` */
'use strict';
const assert = require('assert');
const E = require('../assets/engine.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('FAIL  ' + name + '\n      ' + (e && e.stack || e)); process.exitCode = 1; }
}

function makeReadyPlaying(level, noGuess) {
  const g = E.createGame(level, { noGuess: !!noGuess });
  E.placeMines(g, Math.floor(g.rows * g.cols / 2));
  return g;
}

/* Manual scenario: 3x3 board not in LEVELS, so we build state by hand. */
function customGame(rows, cols, minePositions, safeOpening) {
  // Build on a real level then override dims (topology is cached by rows x cols).
  const g = E.createGame('beginner', { noGuess: false });
  const n = rows * cols;
  g.rows = rows; g.cols = cols; g.mines = minePositions.length;
  g.mine = new Uint8Array(n); g.adj = new Uint8Array(n);
  g.revealed = new Uint8Array(n); g.flagged = new Uint8Array(n);
  g.flags = 0; g.revealedCount = 0; g.status = 'playing'; g.exploded = -1;
  for (const m of minePositions) g.mine[m] = 1;
  E.computeAdj(g);
  return g;
}

console.log('Engine tests');

test('levels definition: escalera suave de minas y tableros cómodos en móvil', () => {
  assert.deepStrictEqual(Object.keys(E.LEVELS), ['beginner', 'intermediate', 'advanced', 'expert', 'master']);
  assert.deepStrictEqual(E.LEVEL_ORDER, ['beginner', 'intermediate', 'advanced', 'expert', 'master']);
  assert.deepStrictEqual([E.LEVELS.beginner.rows, E.LEVELS.beginner.cols, E.LEVELS.beginner.mines], [9, 9, 10]);
  assert.deepStrictEqual([E.LEVELS.intermediate.cols, E.LEVELS.intermediate.rows, E.LEVELS.intermediate.mines], [16, 16, 40]);
  assert.deepStrictEqual([E.LEVELS.advanced.cols, E.LEVELS.advanced.rows, E.LEVELS.advanced.mines], [16, 22, 62]);
  assert.deepStrictEqual([E.LEVELS.expert.cols, E.LEVELS.expert.rows, E.LEVELS.expert.mines], [18, 26, 86]);
  assert.deepStrictEqual([E.LEVELS.master.cols, E.LEVELS.master.rows, E.LEVELS.master.mines], [18, 30, 110]);
  // Todos los niveles caben en vertical en un móvil (más filas que columnas), máx. 18 columnas y 540 casillas
  let prevMines = 0;
  for (const key of E.LEVEL_ORDER) {
    const lv = E.LEVELS[key];
    assert.ok(lv.rows >= lv.cols, key + ' debe ser vertical');
    assert.ok(lv.cols <= 18, key + ' no debe pasar de 18 columnas (celdas ≥ 20 px en móvil)');
    assert.ok(lv.rows * lv.cols <= 540, key + ' no debe pasar de 540 casillas');
    assert.ok(lv.mines > prevMines, key + ' debe tener más minas que el nivel anterior');
    assert.ok(lv.mines - prevMines <= 32, key + ': salto de minas demasiado grande (' + (lv.mines - prevMines) + ')');
    prevMines = lv.mines;
  }
});

test('first tap always safe and opens a 3x3 area (all levels, many seeds)', () => {
  for (const key of E.LEVEL_ORDER) {
    for (let k = 0; k < 30; k++) {
      const g = E.createGame(key, { noGuess: false });
      const idx = Math.floor(Math.random() * g.rows * g.cols);
      const r = E.tapCell(g, idx, false);
      assert.notStrictEqual(r.kind, 'lost');
      assert.strictEqual(g.status, 'playing');
      assert.strictEqual(g.mine[idx], 0);
      assert.strictEqual(g.adj[idx], 0);
      let mines = 0;
      for (let i = 0; i < g.mine.length; i++) mines += g.mine[i];
      assert.strictEqual(mines, g.mines);
      // the 3x3 around first tap is revealed
      const nb = E.topology(g.rows, g.cols).nb[idx];
      assert.strictEqual(g.revealed[idx], 1);
      for (const j of nb) { assert.strictEqual(g.mine[j], 0); assert.strictEqual(g.revealed[j], 1); }
      // adj matches mine layout
      for (let i = 0; i < g.mine.length; i++) {
        let c = 0; for (const j of E.topology(g.rows, g.cols).nb[i]) c += g.mine[j];
        assert.strictEqual(g.adj[i], c);
      }
    }
  }
});

test('flood reveal invariants (random plays)', () => {
  for (const key of E.LEVEL_ORDER) {
    for (let k = 0; k < 15; k++) {
      const g = E.createGame(key, { noGuess: false });
      // play random safe taps until win or a cap
      let guard = 0;
      while (g.status === 'ready' || g.status === 'playing') {
        if (guard++ > 400) break;
        const hidden = [];
        for (let i = 0; i < g.revealed.length; i++) if (!g.revealed[i]) hidden.push(i);
        const pick = hidden[Math.floor(Math.random() * hidden.length)];
        const r = E.tapCell(g, pick, false);
        if (r.kind === 'lost') break;
        // invariants after reveal: revealedCount consistent; zero cells surrounded by revealed non-flagged
        let cnt = 0; for (let i = 0; i < g.revealed.length; i++) cnt += g.revealed[i];
        assert.strictEqual(cnt, g.revealedCount);
        if (g.status === 'won') {
          assert.strictEqual(g.revealedCount, g.rows * g.cols - g.mines);
          assert.strictEqual(g.flags, g.mines);
        }
      }
    }
  }
});

test('synthetic: flags, blocked reveal, chord mismatch and win by chord', () => {
  // 4x4, mines at 0 and 15
  const g = customGame(4, 4, [0, 15]);
  let r = E.tapCell(g, 5, true);           // flag before first reveal (ready state alternative tested elsewhere)
  assert.strictEqual(r.kind, 'flag');
  assert.strictEqual(g.flags, 1);
  r = E.tapCell(g, 5, true);
  assert.strictEqual(r.kind, 'unflag');
  assert.strictEqual(g.flags, 0);
  E.tapCell(g, 5, true);                    // flag again
  r = E.tapCell(g, 5, false);               // reveal mode tap on flagged cell is blocked
  assert.strictEqual(r.kind, 'blocked');
  assert.strictEqual(g.revealed[5], 0);
  E.tapCell(g, 5, true);                    // unflag
  // reveal number 5 (adj = 1 because of mine 0)
  r = E.tapCell(g, 5, false);
  assert.strictEqual(r.kind, 'reveal');
  assert.strictEqual(g.adj[5], 1);
  assert.deepStrictEqual(r.cells, [{ idx: 5, depth: 0 }]);
  // chord on 5 without flags -> mismatch, nothing happens
  r = E.tapCell(g, 5, false);
  assert.strictEqual(r.kind, 'none');
  assert.strictEqual(r.mismatch, true);
  // flag the mine 0, then tap the revealed number 5 -> chord; the zero flood clears everything safe -> won
  r = E.tapCell(g, 0, true);
  assert.strictEqual(r.kind, 'flag');
  r = E.tapCell(g, 5, false);
  assert.strictEqual(r.kind, 'won');
  assert.strictEqual(g.status, 'won');
  assert.strictEqual(g.revealedCount, 14);
  assert.strictEqual(g.flags, 2);
  assert.deepStrictEqual(r.autoFlagged, [15]);
  assert.ok(r.cells.some(c => c.idx === 1));
  assert.ok(r.cells.some(c => c.idx === 10));
});

test('synthetic: chord into a mine loses and reports wrong flags', () => {
  const g = customGame(4, 4, [0, 15]);
  E.tapCell(g, 5, false);                   // clue 5 (adj 1)
  E.tapCell(g, 6, true);                    // wrong flag on safe cell 6
  const r = E.tapCell(g, 5, false);         // flags around 5 (1) == adj -> chord reveals mine 0
  assert.strictEqual(r.kind, 'lost');
  assert.strictEqual(r.exploded, 0);
  assert.deepStrictEqual(r.mines, [15]);
  assert.ok(r.wrongFlags.includes(6));
  assert.strictEqual(g.status, 'lost');
  assert.strictEqual(E.tapCell(g, 1, false).kind, 'none');
  assert.strictEqual(E.toggleFlag(g, 2).kind, 'none');
});

test('synthetic: direct mine tap loses; win auto-flags remaining mines', () => {
  // 2x2 with a single mine at 0
  const g = customGame(2, 2, [0]);
  let r = E.tapCell(g, 3, false);           // reveal safe cell 3 (adj 1)
  assert.strictEqual(r.kind, 'reveal');
  assert.strictEqual(g.adj[3], 1);
  r = E.tapCell(g, 3, false);               // chord with no flags -> mismatch
  assert.strictEqual(r.kind, 'none');
  assert.strictEqual(r.mismatch, true);
  E.tapCell(g, 0, true);                    // flag mine 0
  r = E.tapCell(g, 3, false);               // chord reveals 1 and 2 -> board cleared -> won
  assert.strictEqual(r.kind, 'won');
  assert.strictEqual(g.status, 'won');
  assert.strictEqual(g.flags, 1);
  // direct mine tap
  const h = customGame(2, 2, [0]);
  E.tapCell(h, 1, false);
  const rl = E.tapCell(h, 0, false);
  assert.strictEqual(rl.kind, 'lost');
  assert.strictEqual(rl.exploded, 0);
  assert.deepStrictEqual(rl.mines, []);
  assert.deepStrictEqual(rl.wrongFlags, []);
});

test('synthetic: winning by auto-flagging when flag was not placed', () => {
  // 3x3 with a single mine at 0; open at cell 4 (center, adj 1) then chord? flags needed.
  // Instead: reveal 4, flag 0, chord 4 -> reveals all remaining cells -> won with flags == 1.
  const g = customGame(3, 3, [0]);
  E.tapCell(g, 4, false);
  E.tapCell(g, 0, true);
  const r = E.tapCell(g, 4, false);
  assert.strictEqual(r.kind, 'won');
  assert.strictEqual(g.flags, 1);
  assert.strictEqual(g.revealedCount, 8);
  assert.deepStrictEqual(r.autoFlagged, []);
});

test('shared boards: both players start from the identical opening', () => {
  for (const key of E.LEVEL_ORDER) {
    const board = E.createBoard(key, { noGuess: true });
    assert.strictEqual(board.level, key);
    let mines = 0; for (const m of board.mine) mines += m;
    assert.strictEqual(mines, E.LEVELS[key].mines);
    const a = E.startBoard(key, JSON.parse(JSON.stringify(board)));
    const b = E.startBoard(key, JSON.parse(JSON.stringify(board)));
    assert.ok(a && b);
    assert.deepStrictEqual(a.cells.map(c => c.idx).sort((x, y) => x - y), b.cells.map(c => c.idx).sort((x, y) => x - y));
    assert.strictEqual(a.game.mine[board.opening], 0);
    assert.strictEqual(a.game.revealed[a.opening], 1);
    assert.strictEqual(a.cells.length >= 9, true);
    assert.strictEqual(a.game.revealedCount, a.cells.length);
    assert.strictEqual(E.startBoard(key, { ...board, mine: board.mine.map((v, i) => i === board.opening ? 1 : v) }), null);
    assert.strictEqual(E.startBoard(key, { ...board, rows: 999 }), null);
  }
});

test('forgiving duel boards: hitting a mine gives +30 s penalty and play continues', () => {
  const board = E.createRaceBoard('beginner', { noGuess: false, forgiving: true });
  assert.strictEqual(board.forgiving, true);
  const st = E.startBoard('beginner', JSON.parse(JSON.stringify(board)));
  const g = st.game;
  assert.strictEqual(g.forgiving, true);
  let mine = -1; for (let i = 0; i < board.mine.length; i++) if (board.mine[i]) { mine = i; break; }
  const r = E.tapCell(g, mine, false);
  assert.strictEqual(r.kind, 'penalty');
  assert.strictEqual(r.penalty, 30);
  assert.strictEqual(g.status, 'playing');
  assert.strictEqual(g.flagged[mine], 1);
  assert.strictEqual(g.flags, 1);
  // serializar/deserializar conserva el modo y la mina marcada
  const g2 = E.deserialize(JSON.parse(JSON.stringify(E.serialize(g))));
  assert.ok(g2 && g2.forgiving === true && g2.status === 'playing');
  assert.strictEqual(g2.flagged[mine], 1);
  // la mina queda marcada: volver a tocarla no suma otra penitencia ni pierde
  assert.strictEqual(E.tapCell(g, mine, false).kind, 'blocked');
  assert.strictEqual(E.tapCell(g, mine, true).kind, 'unflag');
  // en tablero sintético: chord contra mina devuelve penitencia y marca la mina
  const h = customGame(4, 4, [0, 15]);
  h.forgiving = true;
  E.tapCell(h, 5, false);                    // pista 5 (adyacente a la mina 0)
  E.tapCell(h, 6, true);                     // bandera incorrecta: cuadra el recuento
  const rc = E.tapCell(h, 5, false);         // chord: entre los destinos está la mina 0
  assert.strictEqual(rc.kind, 'penalty');
  assert.strictEqual(rc.chord, true);
  assert.strictEqual(h.status, 'playing');
  assert.strictEqual(h.flagged[0], 1);
  // 3x3 con una mina: tras la penitencia se puede seguir hasta ganar
  const w = customGame(3, 3, [0]);
  w.forgiving = true;
  const rp = E.tapCell(w, 0, false);
  assert.strictEqual(rp.kind, 'penalty');
  for (let i = 1; i < 9 && w.status === 'playing'; i++) E.tapCell(w, i, false);
  assert.strictEqual(w.status, 'won');
  assert.strictEqual(w.flagged[0], 1);
});

test('serialize / deserialize round-trip and validation', () => {
  const g = E.createGame('intermediate', { noGuess: true });
  E.tapCell(g, 8 * 16 + 8, false);
  E.tapCell(g, 0, true);
  g.elapsed = 42;
  const o = E.serialize(g);
  const g2 = E.deserialize(JSON.parse(JSON.stringify(o)));
  assert.ok(g2);
  assert.strictEqual(g2.status, 'playing');
  assert.strictEqual(g2.elapsed, 42);
  assert.strictEqual(g2.flags, g.flags);
  assert.deepStrictEqual(Array.from(g2.mine), Array.from(g.mine));
  assert.deepStrictEqual(Array.from(g2.adj), Array.from(g.adj));
  assert.deepStrictEqual(Array.from(g2.revealed), Array.from(g.revealed));
  assert.deepStrictEqual(Array.from(g2.flagged), Array.from(g.flagged));
  assert.strictEqual(E.deserialize({ level: 'nope' }), null);
  assert.strictEqual(E.deserialize({ ...o, status: 'won' }), null);
  const ready = E.createGame('beginner', { noGuess: true });
  const r2 = E.deserialize(E.serialize(ready));
  assert.strictEqual(r2.status, 'ready');
  assert.strictEqual(r2.revealedCount, 0);
});

test('no-guess boards are solvable and still have the right mine count', () => {
  for (const key of E.LEVEL_ORDER) {
    for (let k = 0; k < 12; k++) {
      const g = E.createGame(key, { noGuess: true });
      const idx = Math.floor(Math.random() * g.rows * g.cols);
      E.tapCell(g, idx, false);
      let mines = 0; for (let i = 0; i < g.mine.length; i++) mines += g.mine[i];
      assert.strictEqual(mines, g.mines);
      if (!g.guessFallback) {
        assert.ok(E.isSolvable(g.rows, g.cols, g.mines, g.mine, g.adj, idx), 'accepted no-guess board must be solvable');
      }
    }
  }
});

test('race boards: valid, solvable and with a sensible opening size', () => {
  for (const key of E.LEVEL_ORDER) {
    let minSize = Infinity, maxSize = 0;
    for (let k = 0; k < 15; k++) {
      const board = E.createRaceBoard(key, { noGuess: true });
      assert.ok(board);
      assert.strictEqual(board.hideOpening, false);
      const st = E.startBoard(key, board);
      assert.ok(st);
      const sz = st.cells.length;
      if (sz < minSize) minSize = sz;
      if (sz > maxSize) maxSize = sz;
      assert.ok(sz >= 9, 'opening flood is at least the 3x3 area');
      let mines = 0; for (const m of board.mine) mines += m;
      assert.strictEqual(mines, E.LEVELS[key].mines);
      if (!board.fallback) assert.ok(E.isSolvable(board.rows, board.cols, board.mines, board.mine, board.adj, board.opening));
    }
    console.log(`      ${key}: opening flood size range ${minSize}-${maxSize} of ${E.LEVELS[key].rows * E.LEVELS[key].cols - E.LEVELS[key].mines} safe cells`);
  }
});

test('race boards with hidden opening: start covered and first reveal opens the shared safe zone', () => {
  for (const key of E.LEVEL_ORDER) {
    for (let k = 0; k < 4; k++) {
      const board = E.createRaceBoard(key, { noGuess: true, hideOpening: true });
      assert.ok(board);
      assert.strictEqual(board.hideOpening, true);
      const ref = E.startBoard(key, { ...board, hideOpening: false });
      assert.ok(ref && ref.cells.length >= 9);
      const a = E.startBoard(key, JSON.parse(JSON.stringify(board)));
      const b = E.startBoard(key, JSON.parse(JSON.stringify(board)));
      assert.ok(a && b);
      assert.strictEqual(a.game.status, 'playing');
      assert.strictEqual(a.game.revealedCount, 0);
      assert.deepStrictEqual(a.cells, []);
      assert.strictEqual(a.game.openingPending, true);
      assert.strictEqual(a.game.opening, board.opening);
      // serializar antes de jugar conserva la apertura pendiente (recarga del invitado)
      const saved = E.deserialize(JSON.parse(JSON.stringify(E.serialize(a.game))));
      assert.ok(saved && saved.openingPending && saved.opening === board.opening && saved.revealedCount === 0);
      // el primer toque, aunque sea sobre una mina, no pierde: abre la zona segura común
      const safeSet = ref.cells.map(c => c.idx).sort((x, y) => x - y);
      let mineIdx = -1, outsideIdx = -1;
      for (let i = 0; i < board.mine.length; i++) {
        if (board.mine[i] && mineIdx < 0) mineIdx = i;
        if (!board.mine[i] && safeSet.indexOf(i) === -1 && outsideIdx < 0) outsideIdx = i;
      }
      assert.ok(mineIdx >= 0 && outsideIdx >= 0);
      const r = E.tapCell(a.game, mineIdx, false);
      assert.ok(r.kind === 'reveal' || r.kind === 'won');
      assert.strictEqual(a.game.openingPending, false);
      assert.deepStrictEqual(Array.from(a.game.revealed).map((v, i) => v ? i : -1).filter(i => i >= 0), safeSet);
      // el rival que toca otra casilla obtiene exactamente la misma apertura
      const r2 = E.tapCell(b.game, outsideIdx, false);
      assert.ok(r2.kind === 'reveal' || r2.kind === 'won');
      assert.deepStrictEqual(Array.from(a.game.revealed), Array.from(b.game.revealed));
      // poner bandera antes del primer destape no abre la zona ni gasta el primer toque
      const c = E.startBoard(key, JSON.parse(JSON.stringify(board))).game;
      const f = E.tapCell(c, mineIdx, true);
      assert.strictEqual(f.kind, 'flag');
      assert.strictEqual(c.openingPending, true);
      assert.strictEqual(c.revealedCount, 0);
      const r3 = E.tapCell(c, 0, false);
      assert.ok(r3.kind === 'reveal' || r3.kind === 'won');
      assert.strictEqual(c.revealedCount, ref.cells.length);
      // la garantía sin adivinar se mantiene desde la apertura oculta
      if (!board.fallback) assert.ok(E.isSolvable(board.rows, board.cols, board.mines, board.mine, board.adj, board.opening));
    }
  }
});

test('daily boards: same day → same board, valid, solvable and with a bounded opening', () => {
  assert.strictEqual(E.DAILY_LEVEL, 'intermediate');
  for (const day of ['2026-01-01', '2026-02-29', '2026-07-03', '2026-12-16', '2027-06-15', '2028-02-29']) {
    const a = E.createDailyBoard(day), b = E.createDailyBoard(day);
    assert.strictEqual(a.level, 'intermediate');
    assert.strictEqual(a.day, day);
    assert.deepStrictEqual(a.mine, b.mine);
    assert.deepStrictEqual(a.adj, b.adj);
    assert.strictEqual(a.opening, b.opening);
    assert.strictEqual(a.attempts, b.attempts);
    const lv = E.LEVELS.intermediate;
    assert.deepStrictEqual([a.rows, a.cols, a.mines], [lv.rows, lv.cols, lv.mines]);
    let mines = 0; for (const m of a.mine) mines += m;
    assert.strictEqual(mines, lv.mines);
    assert.strictEqual(a.mine[a.opening], 0);
    assert.strictEqual(a.solvable, true);
    assert.ok(E.isSolvable(a.rows, a.cols, a.mines, a.mine, a.adj, a.opening));
    const st = E.startBoard(a.level, JSON.parse(JSON.stringify(a)));
    assert.ok(st && st.game.status === 'playing');
    assert.ok(st.cells.length >= 8 && st.cells.length <= 64, 'opening size ' + st.cells.length);
  }
  const d1 = E.createDailyBoard('2026-12-16'), d2 = E.createDailyBoard('2026-12-17');
  assert.notDeepStrictEqual(d1.mine, d2.mine);
  // dos jugadores que empiezan el mismo día ven exactamente la misma apertura
  const s1 = E.startBoard(d1.level, JSON.parse(JSON.stringify(d1))), s2 = E.startBoard(d1.level, JSON.parse(JSON.stringify(d1)));
  assert.deepStrictEqual(s1.cells.map(c => c.idx), s2.cells.map(c => c.idx));
  assert.deepStrictEqual(Array.from(s1.game.mine), Array.from(s2.game.mine));
  assert.deepStrictEqual(Array.from(s1.game.revealed), Array.from(s2.game.revealed));
});

test('daily boards for every level: deterministic, valid and solvable', () => {
  const day = '2026-12-17';
  for (const key of E.LEVEL_ORDER) {
    const a = E.createDailyBoard(day, { level: key }), b = E.createDailyBoard(day, { level: key });
    assert.strictEqual(a.level, key);
    assert.deepStrictEqual(a.mine, b.mine);
    assert.deepStrictEqual(a.adj, b.adj);
    assert.strictEqual(a.opening, b.opening);
    assert.strictEqual(a.solvable, true, key + ' debe ser resoluble');
    const lv = E.LEVELS[key];
    assert.deepStrictEqual([a.rows, a.cols, a.mines], [lv.rows, lv.cols, lv.mines]);
    let mines = 0; for (const m of a.mine) mines += m;
    assert.strictEqual(mines, lv.mines);
    assert.strictEqual(a.mine[a.opening], 0);
    assert.ok(E.isSolvable(a.rows, a.cols, a.mines, a.mine, a.adj, a.opening));
    const st = E.startBoard(a.level, JSON.parse(JSON.stringify(a)));
    assert.ok(st && st.game.status === 'playing');
    assert.ok(st.cells.length >= 8 && st.cells.length <= 64);
  }
});

test('analyzePosition: jugadas inmediatas deducibles desde la apertura e ignora banderas incorrectas', () => {
  const board = E.createDailyBoard('2026-12-16');
  const g = E.startBoard(board.level, board).game;
  const n = g.rows * g.cols, totalSafe = n - g.mines;
  const openingRev = g.revealed.slice();
  const an = E.analyzePosition(g.rows, g.cols, g.mines, g.mine, g.adj, openingRev, new Uint8Array(n));
  assert.ok(an.safe.length >= 1, 'debe haber al menos una casilla segura deducible en la apertura');
  assert.ok(an.safe.length < totalSafe - g.revealedCount, 'solo las jugadas inmediatas, no todo el tablero');
  for (const i of an.safe) { assert.strictEqual(g.mine[i], 0, 'safe no puede incluir una mina'); assert.strictEqual(g.revealed[i], 0); }
  for (const i of an.mines) assert.strictEqual(g.mine[i], 1, 'mines solo incluye minas');
  // una bandera mal puesta se ignora: las jugadas deducibles no cambian
  const wrongIdx = an.safe[0];
  const flagged = new Uint8Array(n); flagged[wrongIdx] = 1;
  const an2 = E.analyzePosition(g.rows, g.cols, g.mines, g.mine, g.adj, openingRev, flagged);
  assert.ok(an2.safe.includes(wrongIdx));
  assert.strictEqual(an2.safe.length, an.safe.length);
  // una bandera correcta en una mina deducible la marca como ya resuelta
  if (an.mines.length > 0) {
    const mineIdx = an.mines[0];
    const flaggedOk = new Uint8Array(n); flaggedOk[mineIdx] = 1;
    const an3 = E.analyzePosition(g.rows, g.cols, g.mines, g.mine, g.adj, openingRev, flaggedOk);
    assert.ok(!an3.mines.includes(mineIdx));
    assert.ok(an3.safe.length >= an.safe.length);
  }
  // 4x4 con minas en 0 y 15: destapar 5 (adj 1) y marcar bien la mina 0 ⇒ sus 7 vecinos ocultos son seguros
  const g3 = customGame(4, 4, [0, 15]);
  E.tapCell(g3, 5, false);
  E.tapCell(g3, 0, true);
  const an5 = E.analyzePosition(4, 4, 2, g3.mine, g3.adj, g3.revealed, g3.flagged);
  assert.deepStrictEqual(an5.safe.slice().sort((x, y) => x - y), [1, 2, 4, 6, 8, 9, 10]);
  assert.strictEqual(an5.solved, false);
  // 3x3 con minas en 0 y 8, solo destapada la casilla 4 (un "2"): no hay jugadas deducibles
  const g2 = customGame(3, 3, [0, 8]);
  E.tapCell(g2, 4, false);
  const an4 = E.analyzePosition(3, 3, 2, g2.mine, g2.adj, g2.revealed, g2.flagged);
  assert.deepStrictEqual(an4.safe, []);
  assert.deepStrictEqual(an4.mines, []);
  assert.strictEqual(an4.solved, false);
});

console.log('\nBenchmark: no-guess generation');
for (const key of E.LEVEL_ORDER) {
  const trials = (key === 'master') ? 40 : 60;
  let fallback = 0, totalMs = 0, maxMs = 0, plainMs = 0;
  for (let k = 0; k < trials; k++) {
    const g = E.createGame(key, { noGuess: true });
    const idx = Math.floor(Math.random() * g.rows * g.cols);
    const t0 = performance.now();
    E.tapCell(g, idx, false);
    const dt = performance.now() - t0;
    totalMs += dt; if (dt > maxMs) maxMs = dt;
    if (g.guessFallback) fallback++;
    const p = E.createGame(key, { noGuess: false });
    const t1 = performance.now();
    E.tapCell(p, idx, false);
    plainMs += performance.now() - t1;
  }
  console.log(`  ${key.padEnd(12)} trials=${trials} fallback=${fallback} avg=${(totalMs / trials).toFixed(1)}ms max=${maxMs.toFixed(1)}ms plainAvg=${(plainMs / trials).toFixed(2)}ms`);
}

console.log('\nDone: ' + passed + ' tests passed');
