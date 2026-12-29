# Data contracts

## Scene v1

The top-level keys are `version`, `title`, `view`, `palette`, `background`, `parameters`, and `layers`. The view is `[left,right,bottom,top]`. Positive y points upward. Color values use six hex digits. Layers refer to named palette slots. Equal z values retain their input array order.

| Item | Contract |
| --- | --- |
| Parameter | `id`, `label`, `value`, `range`, `step`. Values lie on steps from the range start. |
| Layer | `id`, `label`, `kind`, `domain`, `equations`, `transform`, `paint`, `z`, `locked`. |
| Transform | Positive diagonal scale, then rotation in radians, then x/y offset. |
| Paint | Palette slot, scalar opacity, and line width in world units. Width uses the smaller screen scale. |
| Stroke | Scalar x(t) and y(t) over the closed parameter interval. No closing segment. |
| Region | Scalar x(t) and y(t) over the closed interval, closed by a straight chord. Nonzero winding. |
| Polygon | Two equal arrays of 3 to 16 vertex coordinates. Straight edges and enclosed fill, with a full-period domain marker. |
| Ellipse | Two positive scalar radii over the full nominal period. Its interior uses a quadratic inequality. |
| Lock | Protects layer records, viewport, referenced parameters and referenced colors. Unlock is an explicit edit. |

Scalar nodes are numbers or arrays. Operators are `["var","name"]`, `["+",a,b]`, `["-",a,b]`, `["*",a,b]`, `["sin",a]`, `["cos",a]`, and `["sum",first,last,body]`. The sum binds integer `i`. Parametric layers bind `t`. Domains and declared slider ranges are checked together. No expression accepts code, arbitrary division, negative scaling, unbounded loops or payload keys. [Scene validator](../src/scene.js), [scalar grammar](../src/ast.js).

## Desmos rows v1

The document carries viewport, paper color, and ordered expressions. Each row has an id, LaTeX, a closed parameter domain or null, color, drawing mode, opacity and width. A null domain represents a filled positive quadratic inequality or a filled polygon. Parametric rows use `(X(t),Y(t))` with the expression domain carried as metadata. Transforms and current parameter values are substituted. Keep scene JSON for sliders and named palette slots.

In the public calculator, paste each LaTeX row, set its parameter domain, and apply the row's fill and color. The paper color belongs to the Locus Ink replay. Style controls and stroke thickness can differ in the public calculator. [Desmos parametric equations](https://help.desmos.com/hc/en-us/articles/4406906208397-Parametric-Equations).

## Error and resource budgets

| Budget | Limit |
| --- | --- |
| Scene file | 1 MiB |
| Layers / sliders / palette colors | 96 / 256 / 32 |
| Expanded AST nodes / depth | 18,000 / 18 |
| Conservative curve samples | 130,000 at maximum raster scale |
| Raster resolution | Up to 512 per axis, up to 4 by 4 subpixel samples, work counter capped |
| Browser image | 8 MB compressed, 16 megapixels before decoding, at most 512 per axis for canvas normalization |
| Browser fit | 48 by 48 working grid, 6 default candidates, 20-second worker deadline |
| Portable reference | P6 PPM, at most 1,048,576 pixels |

Stroke rasterization charges a path-bound preparation pass, clipped segment work, and the visited mask region at larger resolutions. A conservative expanded endpoint rectangle encloses every possible stroke hit. Sparse strokes clear the previous mask region before accumulating their own union; near-full and small masks retain the contiguous scan. This preserves single blending at overlapping segments and the same work limit for dense strokes.

The CLI displays structured errors. Known input, work-limit, output-conflict and export failures carry typed codes. A failed editor transaction preserves the previous document. A canceled or stale worker result cannot replace the active scene. [CLI](../src/cli.js), [editor](../src/editor.js), [browser worker](../web/worker.js).
