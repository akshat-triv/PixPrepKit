/** 4-connected color matching. Run inside a worker for full-size images.
 * Returns original alpha times keep factor, never modifies the source.
 * tolerance and softness are fractions of the RGB cube diagonal. */
export function alphaMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  rgb: readonly [number, number, number],
  tolerance: number,
  softness: number,
  scope: 'edges' | 'global' | number = 'edges',
) {
  const n = width * height
  if (
    ![width, height].every((x) => Number.isInteger(x) && x > 0 && x <= 4096) ||
    n > 8_000_000 ||
    rgba.length !== 4 * n
  )
    throw new RangeError('Invalid mask dimensions.')
  if (![tolerance, softness].every((x) => x >= 0 && x <= 1) || !rgb.every((x) => x >= 0 && x <= 255))
    throw new RangeError('Invalid color or threshold.')
  const out = new Uint8ClampedArray(n)
  const seen = new Uint8Array(n)
  const queue = new Uint32Array(scope === 'global' ? 0 : n)
  let read = 0,
    write = 0
  for (let i = 0; i < n; i++) out[i] = rgba[i * 4 + 3]!
  function visit(i: number) {
    if (seen[i]) return
    seen[i] = 1
    const o = 4 * i
    const d =
      Math.sqrt((rgba[o]! - rgb[0]) ** 2 + (rgba[o + 1]! - rgb[1]) ** 2 + (rgba[o + 2]! - rgb[2]) ** 2) /
      (255 * Math.sqrt(3))
    if (out[i] && d > tolerance + softness) return
    const keep = d <= tolerance ? 0 : softness ? Math.min(1, (d - tolerance) / softness) : 1
    out[i] = out[i]! * keep
    if (scope !== 'global') queue[write++] = i
  }
  if (scope === 'global') {
    for (let i = 0; i < n; i++) visit(i)
    return out
  }
  if (scope === 'edges') {
    for (let x = 0; x < width; x++) {
      visit(x)
      visit(n - width + x)
    }
    for (let y = 0; y < height; y++) {
      visit(y * width)
      visit(y * width + width - 1)
    }
  } else {
    if (!Number.isInteger(scope) || scope < 0 || scope >= n) throw new RangeError('Seed outside image')
    visit(scope)
  }
  while (read < write) {
    const i = queue[read++]!,
      x = i % width
    if (x > 0) visit(i - 1)
    if (x + 1 < width) visit(i + 1)
    if (i >= width) visit(i - width)
    if (i + width < n) visit(i + width)
  }
  return out
}
