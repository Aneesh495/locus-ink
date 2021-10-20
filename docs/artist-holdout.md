# Artist-held-out evaluation

The frozen set contains 24 human-authored objects from two licensed collections. The model's scratch training used synthetic scenes from four motif families. The artist corpus includes mechanics, objects, animals and symbols outside those families. The manifest pins the upstream inputs and prompt assignments before evaluation. [Frozen fixture manifest](../fixtures/artist/manifest.json), [attribution and protocol](../fixtures/artist/README.md).

Each object ran as text-only, image-only and text plus image. The 24 text-only requests returned `UNSUPPORTED_INTENT`. Each combined request fitted its reference and reported that the description was outside the supported motif vocabulary. Each image-bearing result was edited and independently replayed so that the gate requires working equations, even for thin strokes and openings.

| Collection | Image targets | Studio median IoU | Moment baseline | Adaptive raster |
| --- | ---: | ---: | ---: | ---: |
| OpenMoji color | 12 | 0.838 | 0.660 | 0.700 |
| Bootstrap monochrome | 12 | 0.956 | 0.446 | 0.429 |

Combined runs produced the same visual medians because the unseen descriptions fell back to the reference. All four visual strata passed the frozen 0.55 median IoU criterion, and all 48 image-bearing edits passed equation replay. All 48 shipped-model and handcrafted captures selected the same programs for this corpus. The new topology-aware contour stage drove the visual gains. Model-based semantic generalization to these objects remains open.

The adaptive baseline greedily splits RGB tiles by error reduction. It and the component-moment baseline were each capped at the actual number of layers selected by the studio for that target. The artwork methods share a layer ceiling and candidate cap. Actual expression counts and measured CPU time differ. Raw timing and layer data are packaged by case. [Campaign code](../tools/artist-campaign.js), [adaptive baseline](../tools/adaptive-tiles.js).

```sh
node tools/artist-eval.js .evidence/artist-holdout
node tools/verify-artist.js .evidence/artist-holdout
```

The verifier replays the fixture identities, exported equations, PNG bytes, and deterministic metrics. It compares scene bytes on the capture platform and allows roundoff within 16 machine epsilons per coefficient on another platform. A removed target, substituted render, or changed scene geometry fails even after rehashing.
