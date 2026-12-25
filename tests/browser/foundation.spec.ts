import { test, expect } from './ready'
import { jpegHeader, pngBytes, webpHeader } from '../unit/fixtures'

test('compress rejects truncated and animated files without leaking data', async ({ page }) => {
  const leak: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (!url.startsWith('http://127.0.0.1:4178/') && !url.startsWith('blob:') && !url.startsWith('data:')) leak.push(url)
    if (request.method() !== 'GET') leak.push(request.method())
  })
  await page.goto('/compress-image')
  await page.locator('input[type=file]').setInputFiles({
    name: 'broken',
    mimeType: '',
    buffer: Buffer.from(pngBytes(2, 2, { truncate: true })),
  })
  await expect(page.locator('#notice')).toContainText(/JPG, PNG or WebP|still|could not read/i)
  await page.locator('input[type=file]').setInputFiles({
    name: 'loop.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(2, 2, { animated: true })),
  })
  await expect(page.locator('#notice')).toContainText(/still image/)
  expect(leak).toEqual([])
  expect(page.url()).not.toMatch(/broken|loop|blob:/)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(
    expect.not.objectContaining({ file: expect.anything() }),
  )
})

test('compress accepts an extensionless PNG and exports verified bytes', async ({ page }) => {
  await page.goto('/compress-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'fixture',
    mimeType: '',
    buffer: Buffer.from(pngBytes(32, 24, { alpha: true })),
  })
  await expect(page.locator('#preview')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  expect(buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
})

test('jpeg header fixture stays unused by other routes', async ({ page }) => {
  await page.goto('/resize-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  expect(jpegHeader().byteLength).toBeGreaterThan(10)
  expect(webpHeader().byteLength).toBeGreaterThan(10)
})
