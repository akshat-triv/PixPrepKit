import { test, expect, type Page } from './ready'

async function ring(page: Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 30
    canvas.height = 30
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 30, 30)
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(5, 5, 20, 20)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(12, 12, 6, 6)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/png'),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  return Buffer.from(bytes)
}

async function sampleAlpha(page: Page, buffer: Buffer) {
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return {
      w: bitmap.width,
      h: bitmap.height,
      edge: ctx.getImageData(0, 0, 1, 1).data[3],
      island: ctx.getImageData(15, 15, 1, 1).data[3],
      ring: ctx.getImageData(6, 6, 1, 1).data[3],
      sig: [...new Uint8Array(bytes).subarray(0, 8)],
    }
  }, [...buffer])
}

async function downloadPng(page: Page) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await pending
  return (await import('node:fs/promises')).readFile(await file.path())
}

test('edge mode keeps an enclosed white island and global mode removes it', async ({ page }) => {
  const leak: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') leak.push(request.method())
  })
  await page.goto('/remove-background')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'ring.png',
    mimeType: 'image/png',
    buffer: await ring(page),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('slider', { name: 'Tolerance' }).fill('0')
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  let alpha = await sampleAlpha(page, await downloadPng(page))
  expect(alpha.w).toBe(30)
  expect(alpha.h).toBe(30)
  expect(alpha.edge).toBe(0)
  expect(alpha.island).toBeGreaterThan(200)
  expect(alpha.ring).toBeGreaterThan(200)
  expect(alpha.sig).toEqual([137, 80, 78, 71, 13, 10, 26, 10])

  await page.getByLabel('Selection').selectOption('global')
  await expect(page.getByText(/subject colors/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  alpha = await sampleAlpha(page, await downloadPng(page))
  expect(alpha.island).toBe(0)
  expect(alpha.edge).toBe(0)

  await page.getByLabel('Selection').selectOption('seed')
  await page.getByLabel('Seed X').fill('15')
  await page.getByLabel('Seed Y').fill('15')
  await page.getByRole('button', { name: 'Remove connected to seed' }).click()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  alpha = await sampleAlpha(page, await downloadPng(page))
  expect(alpha.island).toBe(0)
  expect(alpha.edge).toBeGreaterThan(200)
  expect(alpha.ring).toBeGreaterThan(200)

  await page.getByLabel('Selection').selectOption('global')
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  await page.getByLabel('Pointer tool').selectOption('restore')
  await page.getByLabel('Brush size').fill('4')
  const preview = page.locator('#preview')
  const box = await preview.boundingBox()
  expect(box).toBeTruthy()
  await preview.click({ position: { x: (box!.width * 15) / 30, y: (box!.height * 15) / 30 } })
  await expect(page.getByRole('button', { name: 'Undo brush' })).toBeEnabled()
  alpha = await sampleAlpha(page, await downloadPng(page))
  expect(alpha.island).toBeGreaterThan(200)
  await page.getByRole('button', { name: 'Undo brush' }).click()
  alpha = await sampleAlpha(page, await downloadPng(page))
  expect(alpha.island).toBe(0)
  expect(leak).toEqual([])
})

test('replacement export is opaque and oversized images are rejected', async ({ page }) => {
  await page.goto('/remove-background')
  await page.locator('input[type=file]').setInputFiles({
    name: 'ring.png',
    mimeType: 'image/png',
    buffer: await ring(page),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('slider', { name: 'Tolerance' }).fill('0')
  await page.getByLabel('Replace with solid color').check()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  expect(file.suggestedFilename()).toContain('-background-replaced')
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  const alpha = await sampleAlpha(page, buffer)
  expect(alpha.edge).toBe(255)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
  const huge = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 4100
    canvas.height = 8
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/png'),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: Buffer.from(huge),
  })
  await expect(page.locator('#notice')).toContainText(/4096|8 megapixel/i)
})
