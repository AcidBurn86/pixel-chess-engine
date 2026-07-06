// Client-side model: ONNX session + bit-exact sprite render + ordinal evaluation.
// Evaluation is from White's perspective (cp > 0 favors White). Results are cached
// by EPD (placement + side + castling + en passant), shared across search depths.
(function () {
  let session = null, render = null, ctx = null, ready = null;
  let backend = '?', evalCount = 0;
  const cache = new Map();
  const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1';

  function init() {
    if (ready) return ready;
    ready = (async () => {
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.19.2/dist/';
      ort.env.wasm.proxy = false;

      const r = await loadSpriteRenderer('sprites');
      render = r.render;
      const cv = document.createElement('canvas');
      cv.width = cv.height = 320;
      ctx = cv.getContext('2d', { willReadFrequently: true });

      // Prefer WebGPU (GPU), fall back to WASM (CPU). An unsupported backend fails
      // on the warm-up inference, so it stays inside the try.
      const order = navigator.gpu ? ['webgpu', 'wasm'] : ['wasm'];
      const errors = [];
      for (const ep of order) {
        try {
          session = await ort.InferenceSession.create('model/net.onnx', { executionProviders: [ep] });
          await _ord(START_FEN);
          backend = ep;
          break;
        } catch (e) {
          errors.push(`${ep}: ${(e && e.message) || e}`);
          session = null;
        }
      }
      if (!session) throw new Error('no backend could load the model — ' + errors.join(' || '));
    })();
    return ready;
  }

  async function _ord(fen) {
    evalCount++;
    render(ctx, fen);
    return runOrd(session, imageDataToTensor(ctx.getImageData(0, 0, 320, 320)));
  }

  let sinceYield = 0;
  async function evalCp(fen) {
    const k = epd(fen);
    if (cache.has(k)) return cache.get(k);
    const cp = ordToEval(await _ord(fen)).cp;
    cache.set(k, cp);
    // Yield to the event loop periodically so the UI stays responsive on WASM.
    if (++sinceYield >= 4) { sinceYield = 0; await new Promise((r) => setTimeout(r)); }
    return cp;
  }

  async function evalFull(fen) { return ordToEval(await _ord(fen)); }

  function renderTo(canvas, fen) {
    if (render) render(canvas.getContext('2d'), fen);
  }

  window.MODEL = {
    init, evalCp, evalFull, renderTo,
    cacheSize: () => cache.size,
    clearCache: () => cache.clear(),
    evals: () => evalCount,
    backend: () => backend,
  };
})();
