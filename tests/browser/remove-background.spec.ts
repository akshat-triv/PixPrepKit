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

async function downloadFile(page: Page) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await pending
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  return { name: file.suggestedFilename(), buffer }
}

test('manual mode: edges, global, brush restore, undo/redo, and no AI download', async ({ page }) => {
  const leak: string[] = []
  const aiRequests: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') leak.push(request.method())
    if (request.url().includes('u2netp') || request.url().includes('ort-wasm')) aiRequests.push(request.url())
  })

  await page.goto('/remove-background/')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'ring.png',
    mimeType: 'image/png',
    buffer: await ring(page),
  })
  await expect(page.locator('#preview')).toBeVisible()

  // Switch to Manual mode
  await page.getByRole('tab', { name: 'Manual' }).click()
  await page.getByRole('slider', { name: 'Tolerance' }).fill('0')
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()

  // Default: Remove from edges keeps enclosed white island
  let dl = await downloadFile(page)
  expect(dl.name).toContain('-no-bg.png')
  let alpha = await sampleAlpha(page, dl.buffer)
  expect(alpha.w).toBe(30)
  expect(alpha.h).toBe(30)
  expect(alpha.edge).toBe(0)
  expect(alpha.island).toBeGreaterThan(200)
  expect(alpha.ring).toBeGreaterThan(200)
  expect(alpha.sig).toEqual([137, 80, 78, 71, 13, 10, 26, 10])

  // Remove similar colours everywhere removes the enclosed island too
  await page.getByLabel('Removal method').selectOption('global')
  await expect(page.getByText(/across the whole image/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  dl = await downloadFile(page)
  alpha = await sampleAlpha(page, dl.buffer)
  expect(alpha.island).toBe(0)
  expect(alpha.edge).toBe(0)

  // Restore brush restores the island, undo reverts it, redo reapplies it
  await page.getByRole('button', { name: 'Restore brush (R)' }).click()
  await page.getByRole('slider', { name: 'Brush size' }).fill('6')
  const preview = page.locator('#preview')
  const box = await preview.boundingBox()
  expect(box).toBeTruthy()
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2)
  await expect(page.getByRole('button', { name: 'Undo (Ctrl+Z)' })).toBeEnabled()

  dl = await downloadFile(page)
  alpha = await sampleAlpha(page, dl.buffer)
  expect(alpha.island).toBeGreaterThan(200)

  await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click()
  dl = await downloadFile(page)
  alpha = await sampleAlpha(page, dl.buffer)
  expect(alpha.island).toBe(0)

  await page.getByRole('button', { name: 'Redo (Ctrl+Shift+Z)' }).click()
  dl = await downloadFile(page)
  alpha = await sampleAlpha(page, dl.buffer)
  expect(alpha.island).toBeGreaterThan(200)

  expect(leak).toEqual([])
  expect(aiRequests).toEqual([])
})

test('background replacement, JPG export, Start over reset, and oversized rejection', async ({ page }) => {
  await page.goto('/remove-background/')
  await page.locator('input[type=file]').setInputFiles({
    name: 'ring.png',
    mimeType: 'image/png',
    buffer: await ring(page),
  })
  await expect(page.locator('#preview')).toBeVisible()

  await page.getByRole('tab', { name: 'Manual' }).click()
  await page.getByRole('slider', { name: 'Tolerance' }).fill('0')

  // Solid colour background + JPG export
  await page.getByRole('button', { name: 'Solid' }).click()
  await page.getByLabel('Save as').selectOption('jpeg')
  const dl = await downloadFile(page)
  expect(dl.name).toContain('-bg-replaced.jpg')
  const alpha = await sampleAlpha(page, dl.buffer)
  expect(alpha.edge).toBe(255)

  // Start over resets all state
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)

  // Reloading another image starts fresh in Auto mode with Transparent PNG
  await page.locator('input[type=file]').setInputFiles({
    name: 'ring.png',
    mimeType: 'image/png',
    buffer: await ring(page),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Auto' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByLabel('Save as')).toHaveValue('png')

  // Oversized image rejection
  await page.getByRole('button', { name: 'Start over' }).click()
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

test('AI model download failure shows error and allows fallback to Manual mode', async ({ page }) => {
  await page.route('**/assets/models/u2netp-v1.onnx', (route) => route.abort('failed'))
  await page.goto('/remove-background/')
  await page.locator('input[type=file]').setInputFiles({
    name: 'ring.png',
    mimeType: 'image/png',
    buffer: await ring(page),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('button', { name: 'Remove background' }).click()
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: 'Switch to Manual' }).click()
  await expect(page.getByRole('tab', { name: 'Manual' })).toHaveAttribute('aria-selected', 'true')
})

test('Auto AI background removal runs locally via WASM and preserves full resolution', async ({ page }) => {
  test.setTimeout(60000)
  await page.goto('/remove-background/')
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('button', { name: 'Remove background' }).click()
  await expect(page.getByRole('button', { name: 'Undo (Ctrl+Z)' })).toBeEnabled({ timeout: 45000 })
  const dl = await downloadFile(page)
  expect(dl.name).toContain('-no-bg.png')
  const info = await sampleAlpha(page, dl.buffer)
  expect(info.w).toBe(650)
  expect(info.h).toBe(650)
})
