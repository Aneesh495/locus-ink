# Walkthroughs

## 1. Rebuild an equation illustration from text

```sh
node src/cli.js reconstruct --text 'A ringed planet with 7 rings in lagoon' --out .evidence/orbit
```

Open `art.svg` and inspect `scene.json`. The rings use finite sums and bounded domains. The equations, style and render report are generated from that document. [Intent parser and candidate search](../src/fit.js), [orbit program](../src/art.js).

## 2. Use a reference without a prompt

```sh
npm run demo -- --out .evidence/reference
node src/cli.js reconstruct --reference .evidence/reference/reference.ppm --out .evidence/from-image
```

Inspect `derivation.json`. The proposal records motif probabilities and evaluates named candidates. The reference can also lead to open traces, moment ellipses or harmonic color contours. The report includes failed-to-win candidates and their elapsed render times. [Image segmentation](../src/observation.js), [harmonic contours](../src/contour.js).

## 3. Change a layer while preserving the outline

Start `npm start`. Use the demo reference and reconstruct the default description. Set **Front petal rotation** to 0.48 and **Front petal count** to 12, then try Undo and Redo. Open **Protected flower silhouette** in the inspector. Its expression and placement remain constant. Export the scene and reopen it with **Open scene**. [Editor protection](../src/editor.js), [petal revision](../src/art.js), [recorded Chrome sequence](../tools/browser.js).

## 4. Verify an exported program and replay the evidence

```sh
node src/cli.js check --scene .evidence/reference/revised.scene.json --equations .evidence/reference/revised.expressions.json
npm run acceptance -- .evidence/local-acceptance
npm run verify -- .evidence/local-acceptance
```

The first command parses the LaTeX and compares a 128-pixel supersampled render. The campaign replays both the model and the evidence. One negative control changes a protected coefficient and recomputes the evidence manifest. The verifier still rejects the changed geometry. [Independent reader](../src/read-equations.js), [evidence verifier](../tools/verify.js).
