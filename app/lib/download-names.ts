/** Shared download filename helpers. */

export function uniqueDownloadName(name: string, used: Set<string>) {
  if (!used.has(name)) {
    used.add(name)
    return name
  }
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let i = 2
  let next = base + '-' + i + ext
  while (used.has(next)) {
    i += 1
    next = base + '-' + i + ext
  }
  used.add(next)
  return next
}
