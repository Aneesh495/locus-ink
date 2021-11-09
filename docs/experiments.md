# Experiments and open gates

## Workloads

The frozen recipe generates 320 training, 64 validation and 60 held-out scenes with explicit parameter records. Training uses noisy references and drops an input branch on half of updates. Validation selection uses summed modality log loss. Held-out records change palette, phrase templates and sampled coefficient combinations. All four motif families exist during training. The model learns motif logits, count and phase. The runtime grammar constructs the full scene from those predictions.

Seeds are 17, 67 and 149. Each starts from random weights and runs 25 epochs of 320 stochastic updates. Seed 17 is the shipped model. Replay regenerates the corpus, models, measurements and gallery in the same pinned environment. See `training.json`, `splits.json` and `benchmark.json` in the release evidence. [Split recipe](../tools/splits.js), [training loop](../tools/training.js).

## Comparisons

The learned and handcrafted methods see the same prompts and references and share the same candidate cap, maximum layer count, coarse raster and optimizer iteration cap. Vector and raster baselines run only on the 40 targets with an observed image, under the same 80-unit ceiling. A vector unit is a moment-fit ellipse or stroke. A raster unit is a mean-color tile. Actual symbols, units and wall time differ. Positioning and color error remain visible in the per-target data even where a baseline fares better.

Color MAE is mean absolute RGB-channel error in the range 0 to 1. IoU thresholds foreground distance from each image's own paper color. Boundary error is the symmetric nearest-neighbor distance between thresholded boundary pixels at 48 by 48. Editability reports editable layers and named sliders. It does not rate human editing effort. Model classification accuracy and program reconstruction quality are different measurements. [Metrics](../tools/metrics.js), [benchmark](../tools/campaign.js).

The initial moment-only development run did not show a consistent reconstruction improvement from the learned proposals. Candidate seeding, explicit prompt constraints and color segmentation can dominate the held-out pixel score. Preview 2 adds a one-pixel tolerant foreground loss to preserve thin detail in image-only fits and spends more of the same candidate cap on a confident motif. On the 20 image-only development replays, the shipped seed’s mean boundary error went from 1.053 to 0.865 pixels. RGB MAE rose from 0.02169 to 0.02182 and mean layer count rose from 8.55 to 11.1. The release retains each target and method so these tradeoffs are visible.

## Artist and calculator checks

The frozen artist corpus adds 24 licensed objects across two visual styles, tested in 72 modality cases. It is separate from synthetic training and validation. The live calculator check records seven imports with 215 graphable art expressions. [Artist-held-out report](artist-holdout.md), [Desmos workflow](desmos.md).

## Scope by gate

| Gate | Preview evidence | Open item |
| --- | --- | --- |
| G01 | 1,200 legal and 1,200 illegal programs; direct endpoint oracle, raster clipping, integer-grid unit circle and open-stroke fixture. | Conformance covers the v1 grammar and budgets. |
| G02 | Three scratch runs, shared candidate and work caps, held-out color/IoU/boundary/editability comparisons and training traces. | Licensed human-authored training pairs and matched actual compute and symbol counts. An adaptive tiling baseline now runs at the selected layer count on the artist suite. |
| G03 | Twenty frozen synthetic gallery selections across all input modes. Each packages the editable scene, reference, export, replay and a verified edit. | Independent artist styles and motifs are now covered for image reconstruction. Twelve additional explicit composition tests cover new text designs and pigment sampling. Free-form unseen text-only objects remain open. |
| G04 | Independent LaTeX lexer, parser and evaluator, fixed-sample equation replay and six rehashed negative controls. | Seven public Desmos imports also pass a bounded raster comparison with expression and style readback. This verifies the scoped live subset. |
| G05 | Chrome rotates petals and changes count from 8 to 12 while preserving the two protected outlines. The release measures preview and export replay duration. | Coverage is the documented flower workflow. |

The graphics paper motivates separating a differentiable proxy from a re-rendered check. Locus Ink differentiates bilinear registration and scalar curves. It does not use the paper's differentiable visibility estimator. [Differentiable Vector Graphics Rasterization](https://people.csail.mit.edu/tzumao/diffvg/).
