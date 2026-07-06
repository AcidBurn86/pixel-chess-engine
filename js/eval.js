// Preprocessing + ONNX model evaluation.
// input: pixel/255 - 0.5, RGB order, CHW layout [1,3,320,320].
// ordinal output: cont_idx = sum(sigmoid(ord)), cp interpolated over bucket centers.

const BUCKET_CENTER = [-650, -400, -200, -75, 0, 75, 200, 400, 650];
const BUCKET_RANGE = ["-8..-5", "-5..-3", "-3..-1", "-1..-0.5", "-0.5..+0.5",
                      "+0.5..+1", "+1..+3", "+3..+5", "+5..+8"];

function imageDataToTensor(imgData, size = 320) {
  const { data } = imgData;               // RGBA Uint8, length size*size*4
  const n = size * size;
  const out = new Float32Array(3 * n);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = (y * size + x) * 4;
      const q = y * size + x;
      out[q] = data[p] / 255 - 0.5;              // R -> channel 0
      out[n + q] = data[p + 1] / 255 - 0.5;      // G -> channel 1
      out[2 * n + q] = data[p + 2] / 255 - 0.5;  // B -> channel 2
    }
  }
  return out;
}

const _sigmoid = (z) => 1 / (1 + Math.exp(-z));

function _interpCp(idx) {
  idx = Math.max(0, Math.min(8, idx));
  const lo = Math.floor(idx), hi = Math.min(lo + 1, 8), f = idx - lo;
  return BUCKET_CENTER[lo] * (1 - f) + BUCKET_CENTER[hi] * f;
}

// ordLogits: Float32Array(8). Returns {contIdx, cp, bucket, range}.
function ordToEval(ordLogits) {
  let contIdx = 0, bucket = 0;
  for (let i = 0; i < 8; i++) {
    const s = _sigmoid(ordLogits[i]);
    contIdx += s;
    if (s > 0.5) bucket = i + 1;
  }
  return { contIdx, cp: _interpCp(contIdx), bucket, range: BUCKET_RANGE[bucket] };
}

// session: ort.InferenceSession. tensorData: Float32Array(3*320*320).
async function runOrd(session, tensorData, size = 320) {
  const t = new ort.Tensor("float32", tensorData, [1, 3, size, size]);
  const res = await session.run({ input: t });
  return res.ord.data;   // Float32Array(8)
}

if (typeof module !== "undefined" && module.exports)
  module.exports = { imageDataToTensor, ordToEval, runOrd, _interpCp };
