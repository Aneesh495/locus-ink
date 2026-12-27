# Exact finite polynomial curve study

This standalone native JavaScript study accepts one to thirteen synthetic rational two-coordinate control points, expressed as bounded integer or numerator/positive-denominator strings. It is not the existing scene renderer and does not ingest media or external designs. All arithmetic uses reduced arbitrary-precision integer fractions.

The de Casteljau recurrence replaces adjacent control points by their exact affine interpolation. Its left and right triangle boundaries are the control nets for the original curve reparameterized to [0,t] and [t,1]. The independent direct Bernstein sum checks 3,900 finite evaluations of degree zero through three, along with rational subdivision, derivative and endpoint controls. The convex hull bounds follow because the Bernstein weights are nonnegative and sum to one on [0,1]. The derivative control net contains the degree times each successive difference. Higher degree support is bounded, not a claim of unbounded computational behavior.

Next: exact chord deviation bounds and adaptive dyadic partition witnesses, independently checked replay, canonical detached encoding, an offline command and reproducible standalone package. No real rendering, physical geometry, or production change.

For degree n, the chord between the endpoint controls has Bernstein controls L_i=(1-i/n)P_0+(i/n)P_n. Subtracting the two curves yields controls P_i-L_i. Their maximum absolute coordinate is an exact bound in the coordinate max norm at the same parameter, since the Bernstein weights form a convex combination. A singleton has zero chord deviation. Recursively bisecting the parameter interval produces a finite ordered dyadic partition; a leaf is accepted only when its bound is within tolerance. The node/depth budget returns explicit unknown with no partial leaf list. Nodes (including internal nodes) are counted exactly.

The detached report verifier independently reconstructs each restricted control net using Bernstein-to-power coefficients, a binomial affine change of parameter, and conversion from powers back to Bernstein coefficients. It checks full contiguous parameter coverage, exact endpoints and bound, and the full binary-tree node count. It does not call the generator or claim the partition is minimal. Exact replay controls exhaust 120 integer nets of degree zero through three, and deliberately false bounds, gaps, reversed leaves and endpoints are rejected.

Canonical certificate version one binds rational-normalized synthetic points, tolerance, node and depth budgets and the complete mathematical report. Replay rejects changes to the reported bound, endpoints, graph parameters, count, schema or canonical representation; a budget-exhausted computation has no verifiable certificate. The offline module command is `node src/math/curve-cli.js evaluate|split|derivative|hull|bound|approximate|certificate|replay`; it reads a single JSON object from standard input, with `points`, plus `t` for evaluation/subdivision or `tolerance`, `maxNodes`, `maxDepth` for approximation/certificate. Replay takes exact certificate bytes without a trailing newline. No actual external visuals are necessary or consumed.

Build the isolated source-only npm package with `node tools/package-curve-math.js curve-study.tgz`. It includes the mathematical implementation, command, tests, documentation, original MIT license and exact source manifest, not any scene, image, external dataset or rendering runtime. Canonical tar metadata and deterministic stored DEFLATE blocks avoid platform compression differences. In an empty directory, `npm install --offline --ignore-scripts --no-audit --no-fund /path/to/curve-study.tgz` installs it without dependencies. The executable `node_modules/.bin/locus-curve-math` uses the same mathematical command. No public package publication is implied.

The degree-twelve alternating synthetic net tests exact cancellation at the midpoint and verifies every dyadic leaf under a 1/256 coordinate bound; one less than the measured successful node budget returns unknown. This is a finite mathematical envelope, not a wall-clock performance claim.

Exact coordinate extrema can be enclosed independently of polyline approximation. Each dyadic control net supplies an outer interval by its convex hull. Evaluated endpoints supply an attained inner interval. The global minimum lies between the smallest control and smallest attained sample; the maximum lies between the largest attained sample and largest control. Refine only the leaf whose possible improvement beyond the known inner extrema is largest, with deterministic left-to-right ties. Global enclosure terminates when both ends of both coordinates are within the requested tolerance; otherwise the node/depth budget yields unknown with no partial certificate. The verifier reconstructs every dyadic net by the independent power-basis formula, checks exact partition coverage and recomputes both extrema intervals. A quadratic with control ordinate 2 but actual maximum 1 is resolved exactly in three nodes. Tests also check 81 finite cubic nets and 2,673 exact parameter samples against the reported brackets.

The command supports `extrema`, `extrema-certificate`, and `extrema-replay`; the detached version-one extrema envelope is distinct from the chord approximation envelope and binds its exact inputs and global bounds. A complete independently verified range report is required for certificate generation.


## Closed-outline signed moments

Closed rational control nets can be integrated exactly without a sampled
polyline. For a scalar degree-n Bernstein polynomial, every basis function
integrates to 1/(n+1). Products stay in the combined-degree Bernstein basis:
the coefficient at k sums the products at i+j=k with weight
C(n,i) C(m,j) / C(n+m,k). This preserves exact arithmetic without converting
high-degree alternating control nets to separately cancelling monomials.

For an exactly joined closed outline, signed area is
(∮x dy − ∮y dx)/2. The signed first coordinate moments are
∮x² dy/2 and −∮y² dx/2. Their ratios to signed area give the signed centroid;
zero signed area deliberately returns no centroid. These are winding
integrals, not an assertion that a self-intersecting SVG has this unsigned
fill area. Reversing orientation reverses all three integrals.

Compound contours add their signed measures, so a reversed inner contour
subtracts exactly. The affine moment operation maps x'=a*x+b*y+tx and
y'=c*x+d*y+ty using the signed determinant and transforms the first moments
as linear coordinates plus translation times area. It never constructs a
sampled or transformed control net. Reflections reverse signed mass; a
singular affine map has zero signed area and no centroid.

The native acceptance uses an independent power-basis integration oracle
on 729 cubic closed loops, de Casteljau split invariance at 1/3, exact
rectangle and quadratic controls, cancellation and invalid closure.
448 more controls independently transform each integer control point and
reintegrate the complete outline. Rational affine coefficients and
collapsed outlines are included. This remains a standalone synthetic
illustration mathematics toolkit: no scene renderer or source image
is accessed or modified.


The offline command accepts these additional JSON documents:

- `moments`: `{"segments":[[["0","0"],["1","0"]],[["1","0"],["0","0"]]]}`
- `compound-moments`: a document with the single `contours` field,
  containing a list of closed segment sequences.
- `affine-moments`: `segments` and six rational strings in `transform`,
  ordered as a,b,c,d,tx,ty.

Unknown fields, open paths, unsupported bounds, and invalid rational
transforms return exit status 2 and no partial JSON output. The installed
source package runs the same tests, including three independent command
results and the degree-twelve exact integration/subdivision control.
