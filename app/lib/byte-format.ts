/** Decimal byte labels that stay unambiguous when two sizes would otherwise round together. */

const BYTE = 1000
const MEGA = 1_000_000

function defaultDecimals(bytes: number) {
  if (bytes < BYTE) return 0
  if (bytes < MEGA) return bytes % BYTE === 0 ? 0 : 1
  return bytes % MEGA === 0 ? 0 : 2
}

function formatWith(bytes: number, decimals: number) {
  if (bytes < BYTE) return bytes.toLocaleString('en-US') + ' B'
  if (bytes < MEGA) {
    const value = bytes / BYTE
    const text = decimals <= 0 && bytes % BYTE === 0 ? String(value) : value.toFixed(Math.max(decimals, 1))
    return text + ' KB'
  }
  const value = bytes / MEGA
  const text = decimals <= 0 && bytes % MEGA === 0 ? String(value) : value.toFixed(Math.max(decimals, 2))
  return text + ' MB'
}

function exactBytes(bytes: number) {
  return bytes.toLocaleString('en-US') + (bytes === 1 ? ' byte' : ' bytes')
}

export function formatByteSize(bytes: number, peers: number[] = []) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  const group = [bytes, ...peers.filter((value) => Number.isFinite(value) && value >= 0)]
  let decimals = defaultDecimals(bytes)
  const maxDecimals = 6
  while (decimals <= maxDecimals) {
    const label = formatWith(bytes, decimals)
    const clash = group.some(
      (value) => value !== bytes && formatWith(value, Math.max(defaultDecimals(value), decimals)) === label,
    )
    if (!clash) return label
    decimals += 1
  }
  return exactBytes(bytes)
}

export function formatBytePair(left: number, right: number) {
  return { left: formatByteSize(left, [right]), right: formatByteSize(right, [left]) }
}

export function overLimitLabel(bytes: number, limit: number) {
  const over = bytes - limit
  if (!Number.isSafeInteger(bytes) || !Number.isSafeInteger(limit) || over <= 0) return ''
  if (over === 1) return '1 byte over limit'
  return over.toLocaleString('en-US') + ' bytes over limit'
}

export function formatTargetHelp(bytes: number) {
  const count = bytes.toLocaleString('en-US')
  return 'Maximum file size is ' + count + (bytes === 1 ? ' byte.' : ' bytes.')
}
