import { expect, test } from 'vitest'
import { unzipSync } from 'fflate'
import {
  CONVERT_COPY,
  CONVERT_DEFAULTS,
  convertActionLabel,
  convertControlState,
  convertDownloadNames,
  convertFriendlyProcessError,
  convertFriendlyUploadError,
  convertNeedsReencode,
} from '../../app/lib/convert'
import { verifyRasterBlob } from '../../app/lib/image-io'
import { buildStoredZip } from '../../app/lib/zip-export'
import { pngBytes, webpHeader } from './fixtures'

test('rejects a PNG fallback labeled as WebP and keeps real signatures', async () => {
  const png = new Blob([pngBytes()], { type: 'image/png' })
  await expect(verifyRasterBlob(png, 'webp')).rejects.toThrow(/could not export/)
  await expect(verifyRasterBlob(png, 'png')).resolves.toMatchObject({ format: 'png' })
  const webp = new Blob([webpHeader()], { type: 'image/webp' })
  await expect(verifyRasterBlob(webp, 'webp')).resolves.toMatchObject({ format: 'webp' })
})

test('convert defaults stay the single source of truth', () => {
  expect(CONVERT_DEFAULTS).toEqual({
    format: 'png',
    quality: 90,
    background: '#ffffff',
    keepOriginal: false,
  })
})

test('quality and background follow whether any valid image needs re-encoding', () => {
  expect(convertControlState(['jpeg'], 'jpeg', true)).toMatchObject({
    qualityEnabled: false,
    backgroundEnabled: false,
    helper: CONVERT_COPY.allKept,
  })
  expect(convertControlState(['jpeg'], 'jpeg', false)).toMatchObject({
    qualityEnabled: true,
    backgroundEnabled: true,
    helper: '',
  })
  expect(convertControlState(['png'], 'jpeg', true)).toMatchObject({
    qualityEnabled: true,
    backgroundEnabled: true,
    helper: '',
  })
  expect(convertControlState(['webp'], 'webp', true)).toMatchObject({
    qualityVisible: true,
    qualityEnabled: false,
    helper: CONVERT_COPY.allKept,
  })
  expect(convertControlState(['webp'], 'webp', false)).toMatchObject({ qualityEnabled: true })
  expect(convertControlState(['jpeg', 'png'], 'jpeg', true)).toMatchObject({
    qualityEnabled: true,
    backgroundEnabled: true,
    helper: CONVERT_COPY.someKept,
  })
  expect(convertControlState(['jpeg', 'jpeg'], 'jpeg', true)).toMatchObject({
    qualityEnabled: false,
    helper: CONVERT_COPY.allKept,
  })
  expect(convertControlState(['jpeg', 'webp'], 'webp', true)).toMatchObject({
    qualityEnabled: true,
    helper: CONVERT_COPY.someKept,
  })
  expect(convertControlState(['jpeg'], 'png', true)).toMatchObject({
    qualityVisible: false,
    qualityEnabled: false,
    backgroundVisible: false,
  })
  expect(convertControlState(['png'], 'png', false)).toMatchObject({ qualityVisible: false })
  expect(convertNeedsReencode('jpeg', 'jpeg', true)).toBe(false)
  expect(convertNeedsReencode('jpeg', 'jpeg', false)).toBe(true)
})

test('convert upload and process messages stay specific', () => {
  expect(convertFriendlyUploadError(0, 'Select a still JPG, PNG or WebP image.')).toBe(CONVERT_COPY.empty)
  expect(convertFriendlyUploadError(40, 'Please select a still image.', 'png')).toBe(CONVERT_COPY.animated)
  expect(convertFriendlyUploadError(40, 'Select a still JPG, PNG or WebP image.')).toBe(CONVERT_COPY.unsupported)
  expect(convertFriendlyUploadError(40, 'Select a still JPG, PNG or WebP image.', 'png')).toBe(CONVERT_COPY.damaged)
  expect(convertFriendlyUploadError(40, 'Your browser could not read this image.', 'jpeg')).toBe(CONVERT_COPY.damaged)
  expect(convertFriendlyUploadError(40, 'Choose an image under 25 MB.')).toBe('Choose an image under 25 MB.')
  expect(convertFriendlyProcessError('Could not convert this image.')).toBe(CONVERT_COPY.convertFailed)
  expect(convertFriendlyProcessError('Your browser could not export this format. Try another format or a smaller image.')).toBe(
    CONVERT_COPY.browserFormat,
  )
  expect(convertFriendlyProcessError('Something went wrong. Try again.')).toBe('Something went wrong. Try again.')
})

test('convert download names stay unique across the batch and ZIP entries', async () => {
  const names = convertDownloadNames([
    { name: 'logo.png', format: 'jpeg' },
    { name: 'logo.jpg', format: 'jpeg' },
    { name: 'logo.webp', format: 'jpeg' },
  ])
  expect(names).toEqual(['logo-pixprep.jpg', 'logo-pixprep-2.jpg', 'logo-pixprep-3.jpg'])
  expect(convertDownloadNames([{ name: 'café.photo.png', format: 'png' }])).toEqual(['caf-photo-pixprep.png'])
  expect(convertActionLabel('Download', names[1]!, 2, false)).toBe('Download logo-pixprep-2.jpg')
  const zip = await buildStoredZip(
    names.map((name) => ({ name, bytes: new Uint8Array([1, 2, 3]) })),
  )
  expect(Object.keys(unzipSync(zip)).sort()).toEqual(['logo-pixprep-2.jpg', 'logo-pixprep-3.jpg', 'logo-pixprep.jpg'])
})
