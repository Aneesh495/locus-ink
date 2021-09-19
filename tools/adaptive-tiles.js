// Greedy error-reduction baseline. Each split adds exactly one occupied tile.
export function adaptiveTiles(image, maximum) {
  const {width, height, pixels} = image
  const stride = (width + 1) * 3
  const integral = new Float64Array((height + 1) * stride)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y + 1) * stride + (x + 1) * 3
      for (let channel = 0; channel < 3; channel++) {
        const i = offset + channel
        integral[i] = pixels[(y * width + x) * 3 + channel] +
          integral[i - 3] + integral[i - stride] - integral[i - stride - 3]
      }
    }
  }

  function summarize([left, top, right, bottom]) {
    const sums = [0, 1, 2].map(c => integral[bottom * stride + right * 3 + c] - integral[bottom * stride + left * 3 + c] -
      integral[top * stride + right * 3 + c] + integral[top * stride + left * 3 + c])
    const size = (right - left) * (bottom - top)
    return {energy: sums.reduce((total, value) => total + value * value / size, 0),
      color: sums.map(value => Math.round(value / size))}
  }

  function plan(bounds) {
    const [left, top, right, bottom] = bounds
    const summary = summarize(bounds)
    let children = null
    let gain = 0
    function consider(a, b) {
      const improvement = summarize(a).energy + summarize(b).energy - summary.energy
      if (improvement > gain + 1e-8) {
        children = [a, b]
        gain = improvement
      }
    }
    for (let x = left + 1; x < right; x++) consider([left, top, x, bottom], [x, top, right, bottom])
    for (let y = top + 1; y < bottom; y++) consider([left, top, right, y], [left, y, right, bottom])
    return {bounds, color: summary.color, children, gain}
  }

  const boxes = [plan([0, 0, width, height])]
  while (boxes.length < maximum) {
    let best = 0
    for (let i = 1; i < boxes.length; i++) if (boxes[i].gain > boxes[best].gain) best = i
    if (!boxes[best].children) break
    boxes.splice(best, 1, ...boxes[best].children.map(plan))
  }
  const output = new Uint8Array(pixels.length)
  for (const {bounds: [left, top, right, bottom], color} of boxes) {
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) output.set(color, (y * width + x) * 3)
    }
  }
  return {width, height, pixels: output, units: boxes.length}
}
