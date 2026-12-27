import { afterEach, expect, test, vi } from 'vitest'
import {
  decodeImage,
  inspectBytes,
  orientedSize,
  publicMessage,
  safeDownloadName,
  validateInput,
  verifyRasterBlob,
} from '../../app/lib/image-io'
import { createJob } from '../../app/lib/job'
import { asFile, jpegHeader, pngBytes, webpHeader } from './fixtures'
import { AI_COPY, classifyAiFailure } from '../../app/lib/bg-ai-copy'
import { IMAGE_COPY, mixedBatchMessage, rejectionMessage } from '../../app/lib/image-copy'
import { LimitError } from '../../app/lib/image-math'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('detects still JPEG PNG and WebP headers, including extensionless files', async () => {
  expect(inspectBytes(pngBytes(4, 3), 'image/png')).toMatchObject({ format: 'png', width: 4, height: 3, alpha: false })
  expect(inspectBytes(jpegHeader(400, 200), 'image/jpeg')).toMatchObject({
    format: 'jpeg',
    width: 400,
    height: 200,
    orientation: 1,
  })
  expect(inspectBytes(webpHeader(8, 6, { alpha: true }), 'image/webp')).toMatchObject({
    format: 'webp',
    width: 8,
    height: 6,
    alpha: true,
  })
  const nameless = asFile(pngBytes(), 'photo', '')
  await expect(validateInput(nameless)).resolves.toMatchObject({ format: 'png', mimeFallback: true })
})

test('uses signature when MIME is missing or misleading', async () => {
  const file = asFile(pngBytes(), 'shot.jpg', 'image/jpeg')
  await expect(validateInput(file)).resolves.toMatchObject({ format: 'png', mime: 'image/png', mimeFallback: true })
})

test('rejects malformed, truncated and animated containers', () => {
  expect(() => inspectBytes(Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]))).toThrow(IMAGE_COPY.unsupported)
  expect(() => inspectBytes(pngBytes(2, 2, { truncate: true }))).toThrow(IMAGE_COPY.damaged)
  expect(() => inspectBytes(jpegHeader().subarray(0, 6))).toThrow(IMAGE_COPY.damaged)
  expect(() => inspectBytes(pngBytes(2, 2, { animated: true }))).toThrow(IMAGE_COPY.animated)
  expect(() => inspectBytes(webpHeader(8, 6, { animated: true }))).toThrow(IMAGE_COPY.animated)
})

test('rejects oversized header dimensions before decode', async () => {
  const decode = vi.fn()
  vi.stubGlobal('createImageBitmap', decode)
  await expect(validateInput(asFile(pngBytes(9000, 10), 'wide.png', 'image/png'))).rejects.toThrow(/8192/)
  await expect(decodeImage(asFile(jpegHeader(9000, 10), 'wide.jpg', 'image/jpeg'))).rejects.toThrow(/8192/)
  expect(decode).not.toHaveBeenCalled()
})

test('normalizes JPEG orientation 6 and validates decoded output', async () => {
  const header = inspectBytes(jpegHeader(40, 20, 6), 'image/jpeg')
  expect(header.orientation).toBe(6)
  expect(orientedSize(header)).toEqual({ w: 20, h: 40 })
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 20, height: 40, close() {} })),
  )
  const decoded = await decodeImage(asFile(jpegHeader(40, 20, 6), 'phone.jpg', 'image/jpeg'))
  expect(decoded).toMatchObject({ width: 20, height: 40, orientation: 6, format: 'jpeg' })
  decoded.bitmap.close()
})

test('rejects a decoded bitmap outside dimension limits', async () => {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 9000, height: 10, close() {} })),
  )
  await expect(decodeImage(asFile(pngBytes(4, 4), 'ok.png', 'image/png'))).rejects.toThrow(/8192/)
})

test('output verification rejects a silent PNG fallback', async () => {
  const png = new Blob([pngBytes()], { type: 'image/png' })
  await expect(verifyRasterBlob(png, 'webp')).rejects.toThrow(IMAGE_COPY.outputFormat)
  await expect(verifyRasterBlob(png, 'png')).resolves.toMatchObject({ format: 'png' })
})

test('safe names omit paths and application errors omit private file data', () => {
  expect(safeDownloadName('../../Secret Photo.PNG', '-pixprep', 'jpeg')).toBe('Secret-Photo-pixprep.jpg')
  expect(publicMessage(new Error('disk path /tmp/Secret Photo.PNG'))).toBe(IMAGE_COPY.processing)
})

test('job generation cancels stale work and releases tracked URLs', () => {
  const revoked: string[] = []
  vi.stubGlobal('URL', {
    createObjectURL: () => 'blob:local',
    revokeObjectURL: (url: string) => revoked.push(url),
  })
  const job = createJob()
  const first = job.start()
  job.trackUrl('blob:one')
  const second = job.start()
  expect(job.current(first)).toBe(false)
  expect(job.current(second)).toBe(true)
  expect(revoked).toContain('blob:one')
  job.dispose()
})

test('empty and oversized files are told apart from unsupported ones', async () => {
  await expect(validateInput(asFile(new Uint8Array(0), 'a.png', 'image/png'))).rejects.toThrow(IMAGE_COPY.empty)
  await expect(validateInput(asFile(new Uint8Array(6), 'a.png', 'image/png'))).rejects.toThrow(IMAGE_COPY.unsupported)
  await expect(validateInput(asFile(new Uint8Array(25e6 + 1), 'a.png', 'image/png'))).rejects.toThrow(IMAGE_COPY.tooLarge)
})

test('internal range errors stay generic while limit messages reach the visitor', () => {
  expect(publicMessage(new RangeError('Invalid typed array length: 9'))).toBe(IMAGE_COPY.processing)
  expect(publicMessage(new LimitError('Enter a width.'))).toBe('Enter a width.')
  expect(publicMessage(new DOMException('x', 'AbortError'))).toBe(IMAGE_COPY.cancelled)
})

test('batch summaries name files, reasons and counts', () => {
  const bad = (name: string) => ({ file: { name }, error: IMAGE_COPY.empty })
  const good = { file: { name: 'ok.png' } }
  expect(rejectionMessage([bad('a.png')])).toBe(IMAGE_COPY.empty)
  const many = rejectionMessage(['a.png', 'b.png', 'c.png', 'd.png', 'e.png'].map(bad))
  expect(many).toContain('c.png — ' + IMAGE_COPY.empty)
  expect(many).not.toContain('d.png')
  expect(many).toMatch(/And 2 more\.$/)
  expect(mixedBatchMessage([good])).toBe('')
  expect(mixedBatchMessage([good, bad('a.png')])).toBe(
    "1 image added. 1 file can't be used. The reason is in the list. You can continue with the rest.",
  )
  expect(mixedBatchMessage([good, good, bad('a.png'), bad('b.png')], true)).toBe(
    "2 images added. 2 files can't be used. The reasons are in the list. Remove them before downloading.",
  )
})

test('background removal failures are classified by phase and cause', () => {
  expect(classifyAiFailure('download', new TypeError('Failed to fetch'))).toBe('download')
  expect(classifyAiFailure('start', new Error('Failed to fetch dynamically imported module: x'))).toBe('download')
  expect(classifyAiFailure('start', new Error('CompileError: invalid SIMD opcode'))).toBe('unsupported')
  expect(classifyAiFailure('start', new Error('no available backend found'))).toBe('worker')
  expect(classifyAiFailure('start', new RangeError('Out of memory'))).toBe('memory')
  expect(classifyAiFailure('run', new Error('memory access out of bounds'))).toBe('memory')
  expect(classifyAiFailure('run', new Error('kernel failed'))).toBe('processing')
  for (const text of Object.values(AI_COPY)) expect(text).toMatch(/Manual mode/)
})
