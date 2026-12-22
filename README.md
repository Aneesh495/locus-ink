# Locus Ink

Locus Ink turns a description, an image reference, or both into a layered illustration made from equations. Rotate the petals, adjust a domain, change a color, or replace a formula in the browser studio. The scene stays editable when you reopen it. The SVG and PNG are rendered from that scene.

![Locus Ink studio with two overlapping flowers and the scene inspector](docs/media/studio.png)

## Quick start

Use Node **24.21.0**. There are no runtime packages to install. Download and unpack the studio asset from the [GitHub release](https://github.com/Aneesh495/locus-ink/releases), or clone the repository.

```sh
npm run bootstrap
npm start
```

Open [the local studio](http://127.0.0.1:4173). Choose **Try a composition prompt** to build a new scene from named shapes and relative positions. [Composition guide](docs/composition.md).

Choose **Use demo reference**, select **Reconstruct scene**, and change **Front petal count** from 8 to 12. The two protected outlines keep their geometry and paint. Rotate the petals, use Undo, or export an editable [Desmos import script](docs/desmos.md).

```sh
npm run demo -- --out .evidence/demo
node src/cli.js check --scene .evidence/demo/revised.scene.json --equations .evidence/demo/revised.expressions.json
node src/cli.js reconstruct --text 'A ringed planet with 7 rings in lagoon' --out .evidence/planet
```

The CLI accepts binary P6 PPM references. The browser accepts PNG, JPEG, and WebP from disk. Images and prompts are processed locally. Browser reload restores the last validated scene from local storage. Reference images are session-only.

## How it works

Text tokens and compact image measurements feed two trained encoders. The decoder ranks four motif families and predicts a repetition count and a phase. A bounded search instantiates candidate scene programs, adjusts translation and scale using a differentiable color-field proxy, and scores fresh renders. Image-only search also checks foreground coverage around nearby pixels to keep thin features. Image-only input can also yield open traces, ellipses, or Fourier contours from connected color components. The fit report records the selected program, render loss, symbols, timings, editability, registration and rejected alternatives.

The portable scene stores typed scalars, finite sums, parameter ranges, ordered layers, domains, transforms and palette references. Ellipses are restricted implicit inequalities. Regions use nonzero winding over closed parametric boundaries. Open strokes retain their endpoints. The renderer bounds chord error and clips work to the viewport. A separate parser derives geometry from exported expressions and compares a fixed-grid replay to the scene renderer.

[Architecture and decisions](docs/architecture.md) · [Data contracts](docs/contracts.md) · [Walkthroughs](docs/walkthroughs.md) · [Experiments](docs/experiments.md) · [Artist holdout](docs/artist-holdout.md) · [Desmos import](docs/desmos.md) · [Operator runbook](docs/runbook.md)

## Preview coverage

The release evidence contains 2,400 conformance programs, 3 scratch seeds with 8,000 optimizer steps each, 60 synthetic held-out targets, 20 replayable gallery programs and six rehashed semantic negative controls. The Chrome artifact records the mixed-input flower revision, export, undo, persistence and mobile layout.

The text vocabulary and motif grammar are deliberately small. References work best with simple, flat color regions. Thinner details, holes, gradients and complex occlusion can degrade to fewer shapes. The synthetic campaign holds out palettes, phrases and parameter combinations within the four supported motif families. A separate 24-object artist holdout measures visual reconstruction across color and line-art input. The live Desmos check imports seven graphs into the public calculator and compares rendered output. The composition compiler covers explicit placements and pigment sampling. Free-form descriptions of unseen objects and matched-actual-compute comparisons remain open.

Locus Ink infers equations from visual intent. Lucent evaluates equations already supplied by a user. Stencil stores and exports vector drawing state. Syzygy focuses on computational algebraic geometry. [Lucent](https://github.com/Aneesh495/lucent/blob/02a970c89b4ef36e648fad43759ea48504ac6d4b/README.md), [Stencil](https://github.com/Aneesh495/stencil/blob/06b5687606c44ea6f6d13fed2b45b4249640ac24/README.md), [Syzygy](https://github.com/Aneesh495/syzygy/blob/f7f6b41dd4c797aa30e89ca73a1fe33375eeb658/README.md).

Code is [MIT](LICENSE). The synthetic research records use [CC0-1.0](docs/data-license.md). Artist holdout inputs and derivatives keep their upstream licenses.
