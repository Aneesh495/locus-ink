# Architecture

The CLI and browser worker call the same scene and fitting modules. Scene JSON is the editable document. The equation reader parses a separate export grammar. Browser images stay in memory and packaged evidence uses generated or explicitly licensed files.

![System flow](diagrams/01.svg)

## Editable diagrams

Each DOT file can be rendered with `dot -Tsvg source.dot -o target.svg`.

- System flow ([DOT](diagrams/01.dot), [SVG](diagrams/01.svg))
- Scene model ([DOT](diagrams/02.dot), [SVG](diagrams/02.svg))
- Validation and rejection ([DOT](diagrams/03.dot), [SVG](diagrams/03.svg))
- Raster stages ([DOT](diagrams/04.dot), [SVG](diagrams/04.svg))
- Proposal model ([DOT](diagrams/05.dot), [SVG](diagrams/05.svg))
- Training and split use ([DOT](diagrams/06.dot), [SVG](diagrams/06.svg))
- Bounded candidate search ([DOT](diagrams/07.dot), [SVG](diagrams/07.svg))
- Image contour path ([DOT](diagrams/08.dot), [SVG](diagrams/08.svg))
- Protected edit transaction ([DOT](diagrams/09.dot), [SVG](diagrams/09.svg))
- Equation replay ([DOT](diagrams/10.dot), [SVG](diagrams/10.svg))
- Verifier inputs and controls ([DOT](diagrams/11.dot), [SVG](diagrams/11.svg))
- Hosted release chain ([DOT](diagrams/12.dot), [SVG](diagrams/12.svg))

## Decisions

- [One portable program](decisions/01.md)
- [Checked scalar subset](decisions/02.md)
- [Analytic ellipse interior](decisions/03.md)
- [Chord-bounded parametric sampling](decisions/04.md)
- [Split proxy and renderer](decisions/05.md)
- [Small multimodal proposal](decisions/06.md)
- [Freeze evidence before fitting](decisions/07.md)
- [Compete with region geometry](decisions/08.md)
- [Explicit search tradeoffs](decisions/09.md)
- [Independent equation parsing](decisions/10.md)
- [Reversible edits and protection](decisions/11.md)
- [Release with replayable evidence](decisions/12.md)

## References

The proxy and measured re-render follow the distinction between differentiable fitting and image-space evaluation. [Differentiable Vector Graphics Rasterization](https://people.csail.mit.edu/tzumao/diffvg/).

SVG rendering uses path commands and nonzero fill. The exporter uses Desmos ordered-pair parametrics and the supported closed region style. [W3C SVG paths](https://www.w3.org/TR/SVG2/paths.html), [Desmos parametric equations](https://help.desmos.com/hc/en-us/articles/4406906208397-Parametric-Equations).
