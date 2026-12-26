/** PNG header and chunk inspection. Does not decode pixels. */

export interface PngMeta {
  width: number
  height: number
  bitDepth: number
  colorType: number
  animated: boolean
  chunks: string[]
  hasIcc: boolean
  hasSrgb: boolean
  hasGamma: boolean
}

function u32be(bytes: Uint8Array, offset: number) {
  return (
    ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>>
    0
  )
}

function fourcc(bytes: Uint8Array, offset: number) {
  return String.fromCharCode(bytes[offset]!, bytes[offset + 1]!, bytes[offset + 2]!, bytes[offset + 3]!)
}

export function isPng(bytes: Uint8Array) {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
}

export function inspectPngMeta(bytes: Uint8Array): PngMeta {
  if (!isPng(bytes) || bytes.length < 24) throw new Error('Not a PNG')
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  let animated = false
  let sawHdr = false
  const chunks: string[] = []
  while (offset + 12 <= bytes.length) {
    const length = u32be(bytes, offset)
    const type = fourcc(bytes, offset + 4)
    const next = offset + 12 + length
    if (length > bytes.length || next > bytes.length) throw new Error('Truncated PNG')
    chunks.push(type)
    if (type === 'IHDR') {
      if (length !== 13) throw new Error('Invalid PNG header')
      width = u32be(bytes, offset + 8)
      height = u32be(bytes, offset + 12)
      bitDepth = bytes[offset + 16]!
      colorType = bytes[offset + 17]!
      sawHdr = true
    } else if (type === 'acTL') animated = true
    else if (type === 'IEND') break
    offset = next
  }
  if (!sawHdr) throw new Error('Invalid PNG header')
  return {
    width,
    height,
    bitDepth,
    colorType,
    animated,
    chunks,
    hasIcc: chunks.includes('iCCP'),
    hasSrgb: chunks.includes('sRGB'),
    hasGamma: chunks.includes('gAMA'),
  }
}

export function pngFidelityIssue(source: PngMeta, output: PngMeta) {
  if (output.width !== source.width || output.height !== source.height) return 'The optimized PNG changed dimensions.'
  if (source.bitDepth === 16 && output.bitDepth !== 16) return 'Lossless mode kept the original 16-bit PNG.'
  if (source.hasIcc && !output.hasIcc) return 'Lossless mode kept the original colour-profile PNG.'
  if (source.hasSrgb && !output.hasSrgb && !output.hasIcc) return 'Lossless mode kept the original colour-managed PNG.'
  return
}
