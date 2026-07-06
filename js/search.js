// Search: minimax + alpha-beta + quiescence + top-K pruning, returning the PV.
// Evaluation is from White's perspective (White maximizes, Black minimizes). It is
// async because model evaluation (ONNX/WASM) is async; each await keeps the UI live.
(function () {
  const MATE = 800, QDEPTH = 2, XCHG = 6;
  const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const C = () => (window.Chess.Chess || window.Chess);   // constructor (UMD build)
  const topk = (d) => ({ 1: null, 2: 6, 3: 5, 4: 4, 5: 3 }[d] ?? 3);
  // How many ROOT moves to deepen at each ply (iterative-deepening pruning).
  const rootk = (d) => ({ 1: 999, 2: 8, 3: 6, 4: 5, 5: 4 }[d] ?? 4);
  const uci = (m) => m.from + m.to + (m.promotion || '');

  function terminal(b) {
    if (b.in_checkmate()) return b.turn() === 'w' ? -MATE : MATE;
    if (b.in_stalemate() || b.insufficient_material() || b.in_draw()) return 0;
    return null;
  }
  const capV = (m) => 10 * V[m.captured || 'p'] - V[m.piece];
  const score = (m) => (m.captured ? 100 + capV(m) : 0) + (m.san.indexOf('+') >= 0 ? 5 : 0);
  function ordered(b, topK) {
    const ms = b.moves({ verbose: true });
    ms.sort((x, y) => score(y) - score(x));
    return topK ? ms.slice(0, topK) : ms;
  }

  async function quiescence(b, alpha, beta, qd) {
    const t = terminal(b); if (t !== null) return [t, []];
    const stand = await MODEL.evalCp(b.fen());
    if (qd <= 0) return [stand, []];
    const white = b.turn() === 'w', chk = b.in_check();
    let moves, best, line;
    if (chk) {                       // in check: must move (search all evasions)
      moves = ordered(b, null); best = white ? -1e9 : 1e9; line = [];
    } else {                         // quiet: captures only, with stand-pat
      moves = b.moves({ verbose: true }).filter((m) => m.captured);
      if (!moves.length) return [stand, []];
      moves.sort((x, y) => capV(y) - capV(x));
      best = stand; line = [];
      if (white && best >= beta) return [best, []];
      if (!white && best <= alpha) return [best, []];
      if (white && best > alpha) alpha = best;
      if (!white && best < beta) beta = best;
    }
    for (const m of moves) {
      b.move(m);
      const [v, sub] = await quiescence(b, alpha, beta, qd - 1);
      b.undo();
      if ((white && v > best) || (!white && v < best)) { best = v; line = [m].concat(sub); }
      if (white && best > alpha) alpha = best;
      if (!white && best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return [best, line];
  }

  async function minimax(b, depth, alpha, beta, topK) {
    const t = terminal(b); if (t !== null) return [t, []];
    if (depth <= 0) { const r = await quiescence(b, alpha, beta, QDEPTH); return [r[0], []]; }
    const moves = ordered(b, topK), white = b.turn() === 'w';
    let best = white ? -1e9 : 1e9, line = [];
    for (const m of moves) {
      b.move(m);
      const [v, sub] = await minimax(b, depth - 1, alpha, beta, topK);
      b.undo();
      if ((white && v > best) || (!white && v < best)) { best = v; line = [m].concat(sub); }
      if (white) { if (best > alpha) alpha = best; } else { if (best < beta) beta = best; }
      if (alpha >= beta) break;
    }
    return [best, line];
  }

  // Resolve the exchange on `sq`: each side recaptures with its least valuable piece.
  function exchangeLine(fen, sq, qd) {
    const b = new (C())(fen), line = [];
    for (let i = 0; i < qd; i++) {
      const caps = b.moves({ verbose: true }).filter((m) => m.captured && m.to === sq);
      if (!caps.length) break;
      caps.sort((x, y) => V[x.piece] - V[y.piece]);
      line.push(caps[0]); b.move(caps[0]);
    }
    return line;
  }

  const row = (m, cp, fen) => ({
    move: m.san, uci: m.from + m.to + (m.promotion || ''), cp: Math.round(cp),
    pawns: Math.round(cp) / 100, fen, terminal: Math.abs(cp) >= MATE - 1 ? 'mate' : '',
  });

  // rootOrder: UCIs from the previous ply (best-first), used to prune the root.
  async function searchRoot(b, depth, rootOrder) {
    const topK = topk(depth), white = b.turn() === 'w';
    let rootMoves = b.moves({ verbose: true });
    if (rootOrder && depth > 1) {                 // deepen only the root's top-K
      const rank = new Map(rootOrder.map((u, i) => [u, i]));
      rootMoves.sort((x, y) => (rank.has(uci(x)) ? rank.get(uci(x)) : 1e9) - (rank.has(uci(y)) ? rank.get(uci(y)) : 1e9));
      rootMoves = rootMoves.slice(0, rootk(depth));
    }
    const rows = [], lines = {};
    for (const m of rootMoves) {
      b.move(m);
      const [v, sub] = await minimax(b, depth - 1, -1e9, 1e9, topK);
      const fen = b.fen();
      b.undo();
      rows.push(row(m, v, fen));
      lines[m.san] = [m].concat(sub);
    }
    rows.sort((x, y) => (white ? y.cp - x.cp : x.cp - y.cp));
    let pv = [];
    if (rows.length) {
      const main = lines[rows[0].move]; let extra = [];
      if (main && main.length) {
        const last = main[main.length - 1];
        if (last.captured) {
          const bb = new (C())(b.fen());
          for (const mv of main) bb.move(mv);
          extra = exchangeLine(bb.fen(), last.to, XCHG);
        }
      }
      pv = (main || []).concat(extra).map((m) => m.san);
    }
    return { rows, pv };
  }

  async function analyzeMultidepth(fen, maxdepth, onDepth) {
    const out = [];
    let rootOrder = null;
    for (let d = 1; d <= maxdepth; d++) {
      const b = new (C())(fen);
      const t0 = performance.now();
      const { rows, pv } = await searchRoot(b, d, rootOrder);
      rootOrder = rows.map((r) => r.uci);          // ordering used to prune the next ply
      const rec = { depth: d, moves: rows, best: rows[0] || null, pv,
                    took: ((performance.now() - t0) / 1000).toFixed(2), cache: MODEL.cacheSize() };
      out.push(rec);
      if (onDepth) await onDepth(rec);
    }
    return out;
  }

  window.SEARCH = { analyzeMultidepth, searchRoot };
})();
