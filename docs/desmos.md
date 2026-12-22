# Use a scene in Desmos

1. Reconstruct or open a scene in the studio. Choose **Export**, then **Desmos import script**. CLI scene bundles include the same script.
2. Open a blank [Desmos Graphing Calculator](https://www.desmos.com/calculator).
3. Open your browser's developer console for that tab. Run the contents of your exported script. The script checks the calculator address and the empty expression list before adding rows.
4. Edit an expression or its parameter domain in the Desmos expression list.

For manual entry, export **Desmos expressions**. Paste a row's LaTeX into the expression list and apply its bounds, fill mode and color. Keep Locus Ink scene JSON to edit named sliders, locked layers and palette slots in the studio. The Desmos import resolves slider values and transforms at export time. [Desmos parametric equations](https://help.desmos.com/hc/en-us/articles/4406906208397-Parametric-Equations).

The script uses the calculator's expression, style and viewport operations. The paper color is a graphable background inequality. Stroke widths are calibrated at 256 pixels and can differ with display scale. Capture comparison uses a 256 by 256 canvas and the same mathematical bounds on both renderers. [Desmos API expression and screenshot documentation](https://www.desmos.com/api/v1.11/docs/index.html).

## Reproduce the live check

```sh
node tools/desmos-live.js .evidence/desmos-live
node tools/verify-desmos.js .evidence/desmos-live
```

The harness opens the public calculator in an isolated Chrome profile. It imports seven projects through the delivered script and reads back 215 graphable art rows, plus paper rows. It checks row order, formula text, domains, color, fill and line style metadata. It also captures the live render, checks malformed-row handling and confirms that the importer rejects an occupied graph. All operations stay in the open calculator tab.

The release contains live captures, expected renders, row readbacks, a timestamped report, and replay verification. The tested subset includes rotated inequalities, clipped strokes, opacity, exact polygon fills from a text composition, the finite-sum orbital construction, and the final 12-petal illustration.
