# Compose a new scene from text

Choose **Try a composition prompt** in the studio, then choose **Reconstruct scene**. A composition starts with a title and places one named shape per line. The same prompt works in the CLI `reconstruct --text` entry point.

```text
compose: Harbor light
paper #182d3f
moon circle #f6d993 at (5,5) radius 1.8
base rectangle #295d6e at (0,-5.2) size (12,1.2) lock
tower rectangle #ead9be above base by 3.5 size (2.2,6)
roof triangle #c95c46 above tower by 3.5 size (3.4,1.8)
lamp circle #e99353 above tower by 1.8 radius 0.45
wave arc #80afaa at (0,-5.4) radii (5,1.3) angles -170 -10 width 0.16
```

## Shape clauses

| Shape | Size or geometry |
| --- | --- |
| Circle | `radius 1.5` |
| Ellipse | `radii (2,1.5)` |
| Rectangle or triangle | `size (4,3)` |
| Star | `points 5 radii (2,0.8)` |
| Line | `by (3,2)` for its displacement from the anchor |
| Arc or filled elliptical segment | `radii (4,3) angles -90 90` |

After the shape and color, use `at (x,y)`, `above anchor by 2`, `below anchor by 2`, `left of anchor by 2`, or `right of anchor by 2`. Relative offsets use the centers of previously declared shapes. A line starts at its anchor. Angles and the optional `turn 15` modifier use degrees. Use `opacity 0.75` for transparency, `width 0.15` for strokes, and `lock` for a protected layer.

Colors may use six-digit hex values or `sand ink gold coral blue mint plum white black`. With a reference image attached, use `sample` as a shape's color to take the median of a 3-by-3 reference patch around its anchor. The prompt controls geometry, order, and locks. Relative placements resolve when the prompt is compiled. The editor then lets you change the resulting geometry or recompile with new positions.

The format accepts up to 20 shapes and 2,400 characters. The release replay checks ten text compositions and two reference-pigment compositions, their visible edits, protected layers, known pixel probes and independently rendered exports. It also rejects six malformed prompts. [Frozen corpus](../fixtures/composition/holdout.json), [compiler](../src/composition.js), [replay](../tools/verify-composition.js).

Use the same export menu to save the scene, SVG, or a Desmos import script. Rectangles, triangles, and stars export as polygons with exact vertices. [Desmos polygon function](https://help.desmos.com/hc/en-us/articles/4405488514573-Polygons).
