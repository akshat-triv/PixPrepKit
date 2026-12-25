/** Bound work and retain at most a feasible result and a fallback. Bytes need not be monotone. */
export async function compressToTarget<T extends { size: number }>(
  encode: (quality: number) => Promise<T>,
  bytes: number,
  signal?: AbortSignal,
) {
  if (!Number.isSafeInteger(bytes) || bytes < 1) throw new RangeError('Invalid byte target')
  type Sample = { quality: number; file: T }
  let best: Sample | undefined, smallest: Sample | undefined
  const tried = new Set<number>()
  async function probe(q: number) {
    tried.add(q)
    signal?.throwIfAborted()
    const file = await encode(q / 100)
    signal?.throwIfAborted()
    if (!Number.isSafeInteger(file.size) || file.size <= 0) throw new Error('Empty or invalid output')
    if (!smallest || file.size < smallest.file.size) smallest = { quality: q, file }
    if (file.size <= bytes && (!best || q > best.quality)) best = { quality: q, file }
    return file.size <= bytes
  }
  if (!(await probe(100))) {
    for (const q of [10, 30, 50, 70, 90]) await probe(q)
    let lo = best?.quality ?? 10,
      hi = Math.min(100, lo + 20)
    while (hi - lo > 1 && tried.size < 12) {
      const mid = Math.floor((lo + hi) / 2)
      if (await probe(mid)) lo = mid
      else hi = mid
    }
  }
  const result = best ?? smallest
  if (!result) throw new Error('Encoder returned no data')
  return { ...result, met: result.file.size <= bytes, attempts: tried.size }
}
