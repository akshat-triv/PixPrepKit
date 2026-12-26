/** Deterministic synthetic rasters for unit tests. No personal images. */
import { crc32, deflateSync } from 'node:zlib'

function pngChunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body) >>> 0, 8 + data.length)
  return out
}

export function pngBytes(width = 2, height = 2, options: { alpha?: boolean; animated?: boolean; truncate?: boolean } = {}) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = options.alpha ? 6 : 2
  const rows = []
  const bpp = options.alpha ? 4 : 3
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * bpp)
    for (let x = 0; x < width; x++) {
      const i = 1 + x * bpp
      row[i] = x * 40
      row[i + 1] = y * 40
      row[i + 2] = 180
      if (options.alpha) row[i + 3] = x === 0 ? 0 : 255
    }
    rows.push(row)
  }
  const parts = [
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
  ]
  if (options.animated) {
    const actl = Buffer.alloc(8)
    actl.writeUInt32BE(2, 0)
    parts.push(pngChunk('acTL', actl))
  }
  parts.push(pngChunk('IDAT', deflateSync(Buffer.concat(rows))), pngChunk('IEND', Buffer.alloc(0)))
  const full = Buffer.concat(parts)
  return options.truncate ? full.subarray(0, 20) : full
}

export function pngHiddenRgbBytes() {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(3, 0)
  ihdr.writeUInt32BE(1, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const row = Buffer.from([0, 11, 22, 33, 0, 44, 55, 66, 128, 77, 88, 99, 255])
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(row)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

export function png16Bytes(width = 4, height = 4) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 16
  ihdr[9] = 6
  const rows = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 8)
    for (let x = 0; x < width; x++) {
      const i = 1 + x * 8
      row.writeUInt16BE(1000 + x * 100, i)
      row.writeUInt16BE(2000 + y * 100, i + 2)
      row.writeUInt16BE(3000, i + 4)
      row.writeUInt16BE(40000, i + 6)
    }
    rows.push(row)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

export function pngIccBytes() {
  const base = pngBytes(8, 8)
  const profile = deflateSync(Buffer.from('pixprep-test-profile'))
  const name = Buffer.from('demo\0\0')
  return Buffer.concat([
    base.subarray(0, 33),
    pngChunk('iCCP', Buffer.concat([name, profile])),
    base.subarray(33),
  ])
}

export function weakCoverPng(width = 1672, height = 941) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const rows = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3)
    for (let x = 0; x < width; x++) {
      const i = 1 + x * 3
      row[i] = Math.round(40 + 180 * (x / width) + 20 * Math.sin(y / 18))
      row[i + 1] = Math.round(30 + 160 * (y / height) + 15 * Math.cos(x / 22))
      row[i + 2] = Math.round(80 + 90 * Math.sin((x + y) / 40))
      if (y > 80 && y < 140 && x > 70 && x < 520) {
        row[i] = 250
        row[i + 1] = 250
        row[i + 2] = 250
      }
    }
    rows.push(row)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows), { level: 1 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

export function paletteFriendlyPng(width = 640, height = 400) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const colors = [
    [20, 40, 80],
    [220, 70, 50],
    [240, 210, 70],
    [40, 160, 120],
  ]
  const rows = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3)
    for (let x = 0; x < width; x++) {
      const color = colors[(Math.floor(x / 40) + Math.floor(y / 40)) % colors.length]!
      const i = 1 + x * 3
      row[i] = color[0]!
      row[i + 1] = color[1]!
      row[i + 2] = color[2]!
    }
    rows.push(row)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows), { level: 0 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

export function jpegHeader(width = 400, height = 200, orientation = 1) {
  const sof = Buffer.from([
    0xff, 0xc0, 0x00, 0x11, 0x08, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff, 0x03, 0x01,
    0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
  ])
  const parts = [Buffer.from([0xff, 0xd8])]
  if (orientation !== 1) {
    const exif = Buffer.alloc(32)
    exif.write('Exif\0\0', 0, 'binary')
    exif.write('II', 6, 'binary')
    exif.writeUInt16LE(42, 8)
    exif.writeUInt32LE(8, 10)
    exif.writeUInt16LE(1, 14)
    exif.writeUInt16LE(0x0112, 16)
    exif.writeUInt16LE(3, 18)
    exif.writeUInt32LE(1, 20)
    exif.writeUInt16LE(orientation, 24)
    const app = Buffer.alloc(4 + exif.length)
    app[0] = 0xff
    app[1] = 0xe1
    app.writeUInt16BE(exif.length + 2, 2)
    exif.copy(app, 4)
    parts.push(app)
  }
  parts.push(Buffer.from([0xff, 0xfe, 0x00, 0x04, 0x00, 0x00]), sof, Buffer.from([0xff, 0xd9]))
  return Buffer.concat(parts)
}

export function webpHeader(width = 8, height = 6, options: { animated?: boolean; alpha?: boolean } = {}) {
  const payload = Buffer.alloc(10)
  payload[0] = (options.animated ? 0x02 : 0) | (options.alpha ? 0x10 : 0)
  const w = width - 1
  const h = height - 1
  payload[4] = w & 0xff
  payload[5] = (w >> 8) & 0xff
  payload[6] = (w >> 16) & 0xff
  payload[7] = h & 0xff
  payload[8] = (h >> 8) & 0xff
  payload[9] = (h >> 16) & 0xff
  const chunk = Buffer.alloc(8 + payload.length)
  chunk.write('VP8X', 0)
  chunk.writeUInt32LE(payload.length, 4)
  payload.copy(chunk, 8)
  const riffSize = 4 + chunk.length
  const out = Buffer.alloc(12 + chunk.length)
  out.write('RIFF', 0)
  out.writeUInt32LE(riffSize, 4)
  out.write('WEBP', 8)
  chunk.copy(out, 12)
  return out
}

export function asFile(bytes: Buffer, name: string, type: string) {
  return new File([bytes], name, { type })
}
