# Exact finite polynomial curve study

This standalone native JavaScript study accepts one to thirteen synthetic rational two-coordinate control points, expressed as bounded integer or numerator/positive-denominator strings. It is not the existing scene renderer and does not ingest media or external designs. All arithmetic uses reduced arbitrary-precision integer fractions.

The de Casteljau recurrence replaces adjacent control points by their exact affine interpolation. Its left and right triangle boundaries are the control nets for the original curve reparameterized to [0,t] and [t,1]. The independent direct Bernstein sum checks 3,900 finite evaluations of degree zero through three, along with rational subdivision, derivative and endpoint controls. The convex hull bounds follow because the Bernstein weights are nonnegative and sum to one on [0,1]. The derivative control net contains the degree times each successive difference. Higher degree support is bounded, not a claim of unbounded computational behavior.

Next: exact chord deviation bounds and adaptive dyadic partition witnesses, independently checked replay, canonical detached encoding, an offline command and reproducible standalone package. No real rendering, physical geometry, or production change.
