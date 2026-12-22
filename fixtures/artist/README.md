# Frozen artist-held-out references

This suite freezes 24 illustrations and their explicit text prompts before evaluation. None appears in the synthetic training or validation recipe. Twelve color emoji come from OpenMoji and twelve monochrome icons come from Bootstrap Icons. Each reference is normalized to the same 48-pixel working canvas with white paper and a three-pixel margin.

`manifest.json` pins the source revisions, intended object, prompt, upstream bytes, normalized bytes and license for each reference. OpenMoji collaborators and HfG Schwäbisch Gmünd receive credit for their PPM references and for derivative artwork in the evidence. Those files are adapted by resizing and flattening over white, under CC BY-SA 4.0. The Bootstrap reference files are derived from work by the Bootstrap Authors under MIT. License texts are included beside these inputs. [OpenMoji source](https://github.com/hfg-gmuend/openmoji/tree/f9fc506a3f913be9897ab0181d611d4c910a4104/color/72x72), [Bootstrap Icons source](https://github.com/twbs/icons/tree/ce0e49dd063243118a115f17ad1fe1fe7576d552/icons).

## Protocol

Evaluate text-only, image-only and combined input for all 24 objects at the preview's 80-layer and four-candidate caps. Capture every attempt, including rejected or degraded prompts. The text-only task requires the correct object family. A model prediction from the four training families is an unsupported guess on these records, irrespective of its silhouette overlap. A render can be spatially similar without identifying its object.

Use foreground IoU, color MAE, symmetric boundary distance and editable layer count for image-bearing attempts. Compare the shipped model to the handcrafted search at the same cap. Compare both to a component-moment vector baseline and adaptive raster tiles using at most the number of layers selected by the shipped fit for that target. Record actual units, symbols and observed runtime. The shared limits and equal-or-lower primitive budgets do not imply equivalent real compute. A second method winning on some objects is an expected reportable result.

For the image-bearing studio, a usable initial reconstruction should have median foreground IoU at least 0.55 in each collection and mode. Record individual coverage and report both passing and failing collection rows. Verify editability by changing a regular unlocked layer and independently replaying the original and modified expressions. This evaluates the technical edit path, not human editing effort or semantic object understanding.
