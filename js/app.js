// Playable UI: a normal click-to-move board plus the client engine's analysis panel.
// The user sees a classic board; the model sees the synthetic render (the "eye" canvas).
(function () {
  const ChessCtor = (typeof window.Chess === 'function') ? window.Chess : window.Chess.Chess;
  const FILES = 'abcdefgh';
  const GLYPH = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };

  let game = new ChessCtor();
  let selected = null, busy = false, ready = false;
  let lastDepths = [], activeTab = 0;
  let moveLog = [], turnStart = performance.now();

  function recordMove(san, mover, engine) {
    const secs = (performance.now() - turnStart) / 1000;
    moveLog.push({ n: moveLog.length + 1, san, mover, engine, secs });
    turnStart = performance.now();
    renderMoveLog();
  }
  function resetClock() { moveLog = []; turnStart = performance.now(); renderMoveLog(); }
  function renderMoveLog() {
    const el = document.getElementById('movelog');
    if (!moveLog.length) { el.innerHTML = '—'; return; }
    let engT = 0, usrT = 0;
    let h = '<table style="width:100%"><thead><tr><th>#</th><th>move</th><th>by</th><th>time</th></tr></thead><tbody>';
    for (const e of moveLog) {
      const num = Math.ceil(e.n / 2) + (e.mover === 'w' ? '.' : '…');
      if (e.engine) engT += e.secs; else usrT += e.secs;
      h += `<tr><td>${num}</td><td>${e.mover === 'w' ? '⬜' : '⬛'} ${e.san}</td>`
         + `<td>${e.engine ? 'engine' : 'you'}</td><td>${e.secs.toFixed(1)}s</td></tr>`;
    }
    const nEng = moveLog.filter((e) => e.engine).length;
    h += `</tbody></table><div class="meta">engine total ${engT.toFixed(1)}s · you total ${usrT.toFixed(1)}s`
       + ` · engine avg/move ${nEng ? (engT / nEng).toFixed(1) : 0}s</div>`;
    el.innerHTML = h; el.scrollTop = el.scrollHeight;
  }

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board'), dv = $('depthview');
  const sqName = (f, r) => FILES[f] + (8 - r);

  // --- visible error reporting ---
  function showErr(msg) { $('status').innerHTML = '<span style="color:#ff6fae">⚠ ' + msg + '</span>'; }
  window.onerror = (m, src, ln, col) => { showErr(m + ' @' + (src || '').split('/').pop() + ':' + ln); console.error(m, src, ln, col); };
  window.onunhandledrejection = (e) => { showErr('promise: ' + (e.reason && e.reason.message || e.reason)); console.error('unhandledrejection', e.reason); };

  function legalTargets(sq) {
    const t = {};
    for (const m of game.moves({ square: sq, verbose: true }))
      t[m.to] = (m.captured || m.flags.indexOf('e') >= 0) ? 'cap' : 'move';
    return t;
  }

  function renderBoard() {
    boardEl.innerHTML = '';
    const targets = selected ? legalTargets(selected) : {};
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const name = sqName(f, r);
      const sq = document.createElement('div');
      sq.className = 'sq ' + (((f + r) % 2 === 0) ? 'light' : 'dark');
      if (selected === name) sq.classList.add('sel');
      if (targets[name]) { sq.classList.add('tgt'); if (targets[name] === 'cap') sq.classList.add('cap'); }
      const p = game.get(name);
      if (p) {
        const s = document.createElement('span');
        s.className = 'pc ' + p.color; s.style.color = p.color === 'w' ? '#fbfbfb' : '#111';
        s.textContent = GLYPH[p.type]; sq.appendChild(s);
      }
      if (f === 0) { const c = document.createElement('span'); c.className = 'coord'; c.textContent = 8 - r; sq.appendChild(c); }
      sq.onclick = () => onSquare(name);
      boardEl.appendChild(sq);
    }
    let st = game.turn() === 'w' ? 'White to move' : 'Black to move';
    if (game.in_checkmate()) st = 'checkmate — ' + (game.turn() === 'w' ? 'Black' : 'White') + ' wins';
    else if (game.in_draw()) st = 'draw';
    else if (game.in_check()) st += ' — check';
    $('turnline').textContent = st;
  }

  function onSquare(name) {
    if (busy) return;
    const targets = selected ? legalTargets(selected) : {};
    if (selected && targets[name]) { doMove(selected, name); return; }
    const p = game.get(name);
    if (p && p.color === game.turn()) { selected = name; renderBoard(); return; }
    selected = null; renderBoard();
  }

  function doMove(from, to) {
    const cands = game.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    const promo = cands.some((m) => m.promotion) ? 'q' : undefined;   // auto-promote to queen
    const mover = game.turn();
    const mv = game.move({ from, to, promotion: promo });
    recordMove(mv.san, mover, false);
    selected = null; renderBoard(); refresh();
    if ($('auto').checked && !game.game_over()) setTimeout(engineMove, 120);
  }

  const fmtCp = (cp) => Math.abs(cp) >= 799 ? (cp > 0 ? '#White' : '#Black')
    : (cp > 0 ? '+' : '') + (cp / 100).toFixed(2);

  async function showBase(fen) {
    const e = await MODEL.evalFull(fen);
    MODEL.renderTo($('eye'), fen);
    const persp = e.cp > 20 ? 'White is better' : (e.cp < -20 ? 'Black is better' : 'balanced');
    $('evalline').innerHTML = `static eval: <b>${fmtCp(e.cp)}</b> <span style="color:var(--mut)">(${persp})</span>`;
    $('eyemeta').textContent = `bucket ${e.range} · idx ${e.contIdx.toFixed(2)}`;
  }

  function renderTabs(played) {
    const tabs = $('tabs'); tabs.innerHTML = '';
    lastDepths.forEach((rec) => {
      const t = document.createElement('div');
      t.className = 'tab' + (rec.depth === activeTab ? ' on' : '');
      t.textContent = 'ply ' + rec.depth;
      t.onclick = () => { activeTab = rec.depth; renderTabs(played); renderDepth(rec, played); };
      tabs.appendChild(t);
    });
  }

  function renderDepth(rec, played) {
    if (!rec) { dv.innerHTML = ''; return; }
    const b = rec.best;
    let html = '';
    if (b) html += `<div class="evalline">best at ply ${rec.depth}: <b>${b.move}</b> · ${fmtCp(b.cp)}${b.terminal === 'mate' ? ' (mate)' : ''}</div>`;
    html += `<div class="pv"><b>PV:</b> ${rec.pv && rec.pv.length ? rec.pv.join('  ') : '—'}</div>`;
    html += '<table><thead><tr><th>move</th><th>eval</th><th>pawns</th></tr></thead><tbody>';
    rec.moves.slice(0, 8).forEach((m, i) => {
      const mark = played && m.uci === played.uci ? ' ◀ played' : '';
      html += `<tr class="${i === 0 ? 'best' : ''}"><td>${m.move}${mark}</td><td>${fmtCp(m.cp)}</td><td>${m.pawns}</td></tr>`;
    });
    html += `</tbody></table><div class="meta">${rec.took}s · ${rec.cache} positions evaluated (cached)</div>`;
    dv.innerHTML = html;
  }

  let ticker = null, tick0 = 0, tickBase = 0, tickLabel = '';
  function startTicker(label) {
    tickLabel = label; tick0 = performance.now(); tickBase = MODEL.evals();
    if (ticker) clearInterval(ticker);
    ticker = setInterval(() => {
      const s = ((performance.now() - tick0) / 1000).toFixed(1);
      const n = MODEL.evals() - tickBase;
      $('status').textContent = `${tickLabel}… ${s}s · ${n} positions evaluated · ${(n / Math.max(0.1, s)).toFixed(0)}/s [${MODEL.backend()}]`;
    }, 150);
  }
  function stopTicker() { if (ticker) { clearInterval(ticker); ticker = null; } }

  function setBusy(on, msg) {
    busy = on; ['analyze', 'engine', 'undo', 'reset'].forEach((id) => $(id).disabled = on);
    if (!on) { stopTicker(); if (msg) $('status').textContent = msg; }
  }

  async function runAnalysis(fen, depth) {
    const depths = [];
    await SEARCH.analyzeMultidepth(fen, depth, async (rec) => {
      depths.push(rec); lastDepths = depths; activeTab = rec.depth;
      renderTabs(); renderDepth(rec);
    });
    return depths;
  }

  async function analyze() {
    if (busy || !ready) return;
    const fen = game.fen(), depth = +$('depth').value;
    setBusy(true); startTicker('analyzing');
    try {
      await showBase(fen);
      await runAnalysis(fen, depth);
      setBusy(false, 'analysis done');
    } catch (e) { setBusy(false); showErr('analyze: ' + (e.message || e)); console.error(e); }
  }

  async function engineMove() {
    if (busy || !ready || game.game_over()) return;
    const fen = game.fen(), depth = +$('depth').value;
    setBusy(true); startTicker('engine thinking');
    try {
      await showBase(fen);                       // the engine reasons about THIS position
      const depths = await runAnalysis(fen, depth);
      const best = depths[depths.length - 1].best;
      if (best) {
        const mover = game.turn();
        const mv = game.move({ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), promotion: best.uci.length > 4 ? best.uci[4] : undefined });
        recordMove(mv.san, mover, true);
        selected = null; renderBoard();
        activeTab = depth; renderTabs(best); renderDepth(depths[depth - 1], best);
      }
      setBusy(false, best ? `engine played ${best.move}` : 'no legal move');
    } catch (e) { setBusy(false); showErr('engineMove: ' + (e.message || e)); console.error(e); }
  }

  function refresh() { if (ready) showBase(game.fen()); }

  // --- controls ---
  $('analyze').onclick = analyze;
  $('engine').onclick = engineMove;
  $('undo').onclick = () => { if (busy) return; game.undo(); moveLog.pop(); turnStart = performance.now(); renderMoveLog(); selected = null; renderBoard(); refresh(); };
  $('reset').onclick = () => { if (busy) return; game = new ChessCtor(); selected = null; lastDepths = []; renderTabs(); dv.innerHTML = ''; resetClock(); renderBoard(); refresh(); };
  $('fen').onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    try { const g = new ChessCtor(e.target.value.trim()); game = g; selected = null; lastDepths = []; renderTabs(); dv.innerHTML = ''; resetClock(); renderBoard(); refresh(); $('status').textContent = 'FEN loaded'; }
    catch (err) { $('status').textContent = 'invalid FEN'; }
  };

  // --- init ---
  function setBackendBadge() {
    const be = MODEL.backend(); const el = $('backend');
    if (!el) return;
    el.textContent = be === 'webgpu' ? 'WebGPU (GPU) — fast' : 'WASM (CPU) — slower';
    el.className = be === 'webgpu' ? 'gpu' : 'cpu';
  }
  renderBoard();
  $('status').textContent = 'loading model (downloading onnxruntime + net.onnx)…';
  renderMoveLog();
  MODEL.init().then(() => {
    ready = true; $('status').textContent = `model ready · backend ${MODEL.backend()}`;
    setBackendBadge();
    turnStart = performance.now();     // your first-move clock starts once the model is ready
    refresh();
  }).catch((e) => { showErr('loading model: ' + (e.message || e)); console.error(e); });
})();
