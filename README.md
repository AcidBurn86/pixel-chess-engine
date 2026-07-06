# PixelChess ♟️

**A neural net that plays chess by _looking_ — not by calculating.**

PixelChess never really sees "a board." It sees a **picture**, once, in a single
forward pass — no search, no rules, no piece values handed to it. And yet, from
pixels alone, it learned to *feel* who is winning.

Demo in: https://acidburn86.github.io/pixel-chess-engine/

---

## The surprising part

A chess evaluation — "White is up +1.4" — is supposed to be the product of
**thousands of calculations**: material counts, king safety, pawn structure,
tactics several moves deep. It looks like something you *cannot* read off a
single static image.

But if you train a vision model to reproduce a real engine's number, the network
is forced to invent its own **proxies** for everything that number depends on:

- **Material** 🪙 — from pixels alone it learns that a star-shape ≈ a queen and
  is worth far more than a little circle. Nobody told it a queen is 9 points.
- **Position** 🗺️ — king exposure, space, activity, pawn structure: the diffuse
  features that shift an evaluation *without* changing material.
- **Tactics** ⚔️ — faint signals like an undefended piece or an overloaded
  square that statistically correlate with a worse score.

None of it is programmed. It's *inferred* — the model builds its own blurry
notion of chess value the way a strong human builds **intuition**: by
recognizing patterns, not by counting variations.

## Where the analogy breaks (and why there's a search)

Intuition and this network share the same strength — a fast, holistic read of a
position — and the same weakness: intuition **estimates**, it doesn't
**calculate**. The model can feel that a position "looks better for White" and
still miss that a queen hangs to a two-move sequence.

So PixelChess wraps the network in a small **minimax + quiescence** search. The
CNN supplies the *glance*; the search supplies the *calculation* the picture
alone can't. Glance + calculation = a player.

---

## The model's eye — real training examples

These are exactly the images the model was trained on: a flat, hard-edged
board render, 320×320 px. Below each one is the engine's true evaluation vs. what
PixelChess predicts *from the image alone*.

| Position | True eval | PixelChess sees |
|:---:|:---:|:---:|
| ![](examples/ex_0.png) | **−8.0** — Black winning | −6.2 ✅ |
| ![](examples/ex_1.png) | **−2.0** — Black better | −1.7 ✅ |
| ![](examples/ex_2.png) | **−0.3** — roughly equal | −0.3 ✅ |

No board state is ever passed in — just those pixels. The model reads the
picture and returns a score.

---

## Try it

- **Live:** https://acidburn86.github.io/pixel-chess-engine/
- **Locally** — it's a static site, so any file server works:

  ```bash
  python3 -m http.server 8000
  # open http://localhost:8000
  ```

The **Project info** tab on the site tells the full story: how the dataset was
built, how the model was trained and converged, and the honest limitations
(spoiler: it's an intuition, and intuitions can be tactically fooled).

> ⚡ If your browser exposes **WebGPU**, the model runs on the GPU and plays
> noticeably faster; otherwise it falls back to CPU (WASM).

---

## What's in here

A self-contained static site:

```
index.html            the app + the write-up
js/                   render · preprocess · model · search · UI
model/net.onnx        the trained vision model (~4.8 MB)
sprites/              pieces + boards for the bit-exact renderer
examples/             the sample positions shown above
vendor/chess.min.js   move generation & rules
```

The training pipeline, dataset generator, and notebooks are **not** part of this
repo — this is just the finished, self-contained thing that plays. Evaluation
labels were produced with Stockfish.

---

## Author

Built by **Marcos Pimienta** — say hi on X: [@MarcosPimi](https://x.com/MarcosPimi) 👋
