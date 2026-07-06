// Bit-exact render by COMPOSITING pre-rendered sprites (produced by the training
// renderer). Draws the base board (per side to move) and blits each piece sprite at
// an INTEGER offset with no resampling => pixel-identical to the training image.
//
// makeSpriteRenderer(assets, manifest) -> renderBoard(ctx, fen)
//   assets = { base_w, base_b, sprites: { 'w_P':img, ..., 'b_K':img } }
//   each img: HTMLImageElement / ImageBitmap / Canvas (browser) or Image (node-canvas)

const PIECE_KEYS = ['P', 'N', 'B', 'R', 'Q', 'K'];

function makeSpriteRenderer(assets, M) {
  return function renderBoard(ctx, fen) {
    const parts = fen.trim().split(/\s+/);
    const boardPart = parts[0], turn = parts[1] || 'w';
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(turn === 'w' ? assets.base_w : assets.base_b, 0, 0);

    const rows = boardPart.split('/');   // rows[0] = rank 8 (top row)
    const pieces = [];
    for (let r = 0; r < 8; r++) {
      let file = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') { file += +ch; continue; }
        const isW = ch === ch.toUpperCase();
        const rank = 7 - r;                    // 0..7 (rank 1 = 0), matches PIL draw order
        pieces.push({ sq: rank * 8 + file, col: file, row: r, key: (isW ? 'w_' : 'b_') + ch.toUpperCase() });
        file++;
      }
    }
    pieces.sort((a, b) => a.sq - b.sq);        // same draw order as chess.SQUARES
    for (const p of pieces) {
      const cx = M.x0 + (p.col + 0.5) * M.sq;
      const cy = M.y0 + (p.row + 0.5) * M.sq;
      ctx.drawImage(assets.sprites[p.key], Math.round(cx) - M.center, Math.round(cy) - M.center);
    }
  };
}

// Browser loader: fetches base boards + 12 sprites + manifest. Returns {render, manifest}.
async function loadSpriteRenderer(base = 'sprites') {
  const manifest = await (await fetch(base + '/manifest.json')).json();
  const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const [base_w, base_b] = await Promise.all([load(base + '/base_w.png'), load(base + '/base_b.png')]);
  const sprites = {};
  await Promise.all(['w', 'b'].flatMap((c) => PIECE_KEYS.map(async (k) => {
    sprites[c + '_' + k] = await load(`${base}/${c}_${k}.png`);
  })));
  return { render: makeSpriteRenderer({ base_w, base_b, sprites }, manifest), manifest };
}

if (typeof module !== 'undefined' && module.exports)
  module.exports = { makeSpriteRenderer, PIECE_KEYS };
