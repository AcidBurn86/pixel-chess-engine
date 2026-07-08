# PixelChess

A small visual chess evaluator trained from rendered board images and used inside a simple search player.

Demo: https://acidburn86.github.io/pixel-chess-engine/

---

## Overview

PixelChess is an experiment in using a compact convolutional neural network as a visual proxy for chess evaluation.

The model does not receive FEN strings, bitboards, handcrafted features, material counts, legal moves, or NNUE-style inputs. Its input is a rendered 320×320 image of a chess position. The target label is derived from a Stockfish depth-8 evaluation.

The trained network is then used as the evaluation function inside a small chess search loop. For each candidate position, the board is rendered as an image, passed through the model, and assigned an approximate evaluation.

This is not intended to compete with Stockfish, NNUE, Leela, or modern chess engines. The goal is narrower: to test how much positional signal a small vision model can learn from a controlled image representation of a board state.

---

## What this project tests

This project asks a specific question:

> Can a small CNN learn a useful approximation of chess position evaluation from pixels alone?

More precisely:

- input: synthetic board image
- model: ResNet-style CNN
- target: Stockfish depth-8 evaluation bucket
- output: approximate value bucket
- usage: evaluation function inside a simple legal move search

The experiment is about visual representation and approximate value learning. It is not a claim that CNNs for chess are new, nor that image-based chess evaluation is stronger than standard board encodings.

---

## What this project is not

PixelChess is not:

- a replacement for NNUE
- a replacement for Stockfish or Leela
- a claim that CNNs playing board games are novel
- a production chess engine
- a model trained on real camera images
- a system that learns chess rules from pixels
- a precise centipawn evaluator

The model learns a coarse value signal from a controlled synthetic rendering. Search, legal move generation, and rules are still handled by conventional code.

---

## Dataset representation

The model is trained on synthetic board images generated from legal chess positions.

The pieces are intentionally not realistic Staunton pieces. Each piece type is represented by a distinct geometric symbol, and each side uses a distinct color. This removes visual ambiguity and makes the task closer to controlled visual state classification.

Example input:

![Synthetic board input](examples/ex_0.png)
![Synthetic board input](examples/ex_1.png)

The inference path uses the same representation: positions are rendered into the same image format before being passed to the model.

---

## Labels

Evaluation labels are produced with Stockfish at depth 8.

Rather than training the model to predict an exact centipawn value, evaluations are grouped into buckets from clearly better for Black to clearly better for White.

The model predicts one of these evaluation buckets.

This makes the task closer to ordinal classification than exact regression. Adjacent bucket mistakes are expected, especially near equality or small advantages, where the boundary between buckets is not visually sharp.

---

## Current results

On the current test set, the model shows useful but limited value prediction ability.

Approximate results:

| Metric | Result |
|---|---:|
| Correct winning side | ~69% |
| Exact bucket accuracy | ~30% |
| Within ±1 bucket | ~64% |

For a 9-class task, random exact-bucket accuracy would be around 11%. The model’s exact bucket accuracy is substantially above that baseline, and most errors are concentrated near the correct bucket.

### Confusion matrix

Scored on 2,700 held-out test positions (300 per bucket). Rows are the true bucket
(Stockfish), columns are the model prediction; the diagonal (**bold**) is the correct
bucket. Bucket ranges are in pawns, from clearly better for Black (`b0`) to clearly
better for White (`b8`).

| true ↓ / pred → | b0 | b1 | b2 | b3 | b4 | b5 | b6 | b7 | b8 |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| **b0** `-8..-5` | **162** | 72 | 29 | 17 | 5 | 6 | 6 | 3 | 0 |
| **b1** `-5..-3` | 16 | **66** | 105 | 58 | 29 | 15 | 8 | 2 | 1 |
| **b2** `-3..-1` | 11 | 26 | **72** | 86 | 49 | 33 | 14 | 7 | 2 |
| **b3** `-1..-0.5` | 5 | 10 | 61 | **85** | 57 | 44 | 26 | 11 | 1 |
| **b4** `-0.5..+0.5` | 2 | 11 | 31 | 67 | **96** | 63 | 25 | 4 | 1 |
| **b5** `+0.5..+1` | 1 | 7 | 34 | 59 | 71 | **74** | 36 | 14 | 4 |
| **b6** `+1..+3` | 2 | 12 | 23 | 59 | 47 | 79 | **39** | 34 | 5 |
| **b7** `+3..+5` | 0 | 6 | 14 | 25 | 43 | 66 | 79 | **59** | 8 |
| **b8** `+5..+8` | 1 | 4 | 3 | 7 | 6 | 14 | 46 | 68 | **151** |

The main pattern is expected: the model is more confident at the extremes and less precise in the middle. Positions near equality or small advantages are harder to classify exactly, while clearly winning positions are easier.

### Accuracy by bucket

Exact-bucket and within-±1-bucket accuracy per true bucket. The curve is U-shaped:
sharp at the extremes, fuzzy in balanced middlegames where positions look alike and
the difference is tactical rather than visual.

| Bucket | Range | Exact | Within ±1 |
|---|---|--:|--:|
| b0 | `-8..-5` | 54% | 78% |
| b1 | `-5..-3` | 22% | 62% |
| b2 | `-3..-1` | 24% | 61% |
| b3 | `-1..-0.5` | 28% | 68% |
| b4 | `-0.5..+0.5` | 32% | 75% |
| b5 | `+0.5..+1` | 25% | 60% |
| b6 | `+1..+3` | 13% | 51% |
| b7 | `+3..+5` | 20% | 49% |
| b8 | `+5..+8` | 50% | 73% |

---

## How moves are selected

The neural network does not generate moves.

Move generation and legality are handled by conventional chess code. The search loop generates legal candidate moves, applies them, renders the resulting position as an image, and asks the model to evaluate that image.

The basic flow is:

```text
current position
→ generate legal moves
→ render each resulting position
→ evaluate each image with the CNN
→ choose a move using search
```

The current player uses a small search with minimax / alpha-beta and quiescence-style ideas. The CNN supplies the approximate static evaluation.

This means PixelChess is not "playing from pixels only" in the strictest sense. It uses pixels for evaluation, while rules and move generation are explicit.

---

## Why use images at all?

Standard chess engines use much better representations: bitboards, piece lists, hand-engineered features, NNUE accumulators, or policy/value networks over structured board tensors.

This project deliberately uses a visual representation to test a different question: whether a compact vision model can learn enough positional signal from a board image to serve as a rough evaluator.

The result is not meant to be optimal. It is meant to be measurable and inspectable.

---

## Demo

Live demo:

https://acidburn86.github.io/pixel-chess-engine/

The demo runs as a static site.

To serve it locally:

```bash
python3 -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

If the browser supports WebGPU, inference can run faster. Otherwise, it falls back to CPU / WASM depending on browser support.

---

## Repository contents

```text
index.html            static app and project write-up
js/                   rendering, preprocessing, model inference, search, UI
model/net.onnx        trained vision model
sprites/              assets used by the renderer
examples/             sample positions
vendor/chess.min.js   move generation and chess rules
```

The training pipeline and dataset generator are not included in this repository at the moment. This repository contains the self-contained demo and trained model.

---

## Limitations

Important limitations:

- The model is trained on synthetic images, not real camera images.
- The visual format is controlled and consistent between training and inference.
- Stockfish depth 8 is used as the label source, so the target itself is limited.
- The model predicts coarse buckets, not exact centipawn values.
- It can miss tactics that require deeper calculation.
- It does not learn legal move generation from pixels.
- It is weaker than engines using standard chess representations.
- The current evaluation is not a formal Elo measurement.

The strongest interpretation of the result is:

> A compact CNN can learn a useful, approximate value signal from a controlled visual rendering of chess positions.

Not:

> A vision model has learned chess in the same sense as a full chess engine.

---

## Possible next steps

Potential improvements:

- compare against a material-only baseline
- compare against a simple handcrafted evaluation
- train with ordinal loss instead of plain classification
- test regression vs bucket classification
- evaluate playing strength with fixed-depth matches
- add more positions per bucket
- test different visual encodings
- include the full training pipeline for reproducibility

A material-only baseline would be especially useful, because it would show how much of the model's performance comes from material recognition versus positional features.

---

## Author

Built by Marcos Pimienta.

X: [@MarcosPimi](https://x.com/MarcosPimi)