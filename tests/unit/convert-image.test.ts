import { expect, test } from 'vitest'
import { verifyRasterBlob } from '../../app/lib/image-io'
import { pngBytes, webpHeader } from './fixtures'

test('rejects a PNG fallback labeled as WebP and keeps real signatures', async () => {
  const png = new Blob([pngBytes()], { type: 'image/png' })
  await expect(verifyRasterBlob(png, 'webp')).rejects.toThrow(/could not export/)
  await expect(verifyRasterBlob(png, 'png')).resolves.toMatchObject({ format: 'png' })
  const webp = new Blob([webpHeader()], { type: 'image/webp' })
  await expect(verifyRasterBlob(webp, 'webp')).resolves.toMatchObject({ format: 'webp' })
})
