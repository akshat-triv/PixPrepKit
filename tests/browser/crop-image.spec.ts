import { test, expect, type Page } from './ready'
import { readFile } from 'node:fs/promises'
import { runAxe } from './accessible-names'

async function quadrant(page: Page, width = 40, height = 20) {
  const bytes = await page.evaluate(async ({ width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    const hw = width / 2
    const hh = height / 2
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, hw, hh)
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(hw, 0, hw, hh)
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, hh, hw, hh)
    ctx.fillStyle = '#ffff00'
    ctx.fillRect(hw, hh, hw, hh)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/png'),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { width, height })
  return Buffer.from(bytes)
}

async function solid(page: Page, width: number, height: number, color = '#336699') {
  const bytes = await page.evaluate(async ({ width, height, color }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/png'),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { width, height, color })
  return Buffer.from(bytes)
}

async function openCrop(page: Page, buffer: Buffer, name = 'quad.png') {
  await page.goto('/crop-image')
  await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer })
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.locator('input[name=width]')).not.toHaveValue('1')
}

async function downloadCrop(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download cropped image' }).click()
  const file = await download
  const buffer = await readFile(await file.path())
  const pixels = await page.evaluate(async (bytes) => {
    const blob = new Blob([Uint8Array.from(bytes)])
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const sample = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
    return {
      w: bitmap.width,
      h: bitmap.height,
      type: blob.type,
      tl: sample(0, 0),
      tr: sample(bitmap.width - 1, 0),
      bl: sample(0, bitmap.height - 1),
      br: sample(bitmap.width - 1, bitmap.height - 1),
    }
  }, [...buffer])
  return { file, buffer, pixels }
}

async function setNumericCrop(page: Page, values: { width?: string; height?: string; x?: string; y?: string }) {
  if (values.width != null) await page.getByLabel('Width (px)').fill(values.width)
  if (values.height != null) await page.getByLabel('Height (px)').fill(values.height)
  if (values.x != null || values.y != null) {
    await page.locator('.crop-advanced summary').click()
    if (values.x != null) await page.getByLabel('X (px)').fill(values.x)
    if (values.y != null) await page.getByLabel('Y (px)').fill(values.y)
  }
  await page.getByLabel('Width (px)').click()
  await page.getByLabel('Width (px)').blur()
}

test('numeric crop, rotation and flip change downloaded pixels', async ({ page }) => {
  await openCrop(page, await quadrant(page))
  await expect(page.getByLabel('Width (px)')).toHaveValue('40')
  await expect(page.getByLabel('Height (px)')).toHaveValue('20')
  await setNumericCrop(page, { width: '20', height: '10', x: '0', y: '0' })
  let result = await downloadCrop(page)
  expect(result.pixels).toMatchObject({ w: 20, h: 10 })
  expect(result.pixels.tl[0]).toBeGreaterThan(200)

  await page.getByRole('button', { name: 'Rotate right' }).click()
  await expect(page.getByLabel('Width (px)')).toHaveValue('10')
  await expect(page.getByLabel('Height (px)')).toHaveValue('20')
  result = await downloadCrop(page)
  expect(result.pixels).toMatchObject({ w: 10, h: 20 })

  await page.getByRole('button', { name: 'Flip horizontal' }).click()
  result = await downloadCrop(page)
  expect(result.pixels.w).toBe(10)
  expect(result.pixels.h).toBe(20)
})

test('crop keyboard, ratio lock, phone layout and reset', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/crop-image')
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.locator('#file-summary')).toContainText('Original:')
  await expect(page.locator('#file-summary')).not.toContainText('1 × 1 px')
  await page.getByRole('radio', { name: '1:1' }).click()
  const width = await page.locator('form.controls input[name=width]').inputValue()
  const height = await page.locator('form.controls input[name=height]').inputValue()
  expect(width).toBe(height)
  await page.locator('.crop-frame').focus()
  await page.keyboard.press('ArrowRight')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
})

test('locked ratios stay enforced when width or height changes', async ({ page }) => {
  await openCrop(page, await solid(page, 621, 621), 'square.png')
  await page.getByRole('radio', { name: '1:1' }).click()
  await page.getByLabel('Width (px)').fill('320')
  await page.getByLabel('Width (px)').blur()
  await expect(page.getByLabel('Height (px)')).toHaveValue('320')
  let result = await downloadCrop(page)
  expect(result.pixels).toMatchObject({ w: 320, h: 320 })

  await page.getByRole('radio', { name: '16:9' }).click()
  await page.getByLabel('Width (px)').fill('320')
  await page.getByLabel('Width (px)').blur()
  await expect(page.getByLabel('Height (px)')).toHaveValue('180')
  result = await downloadCrop(page)
  expect(result.pixels).toMatchObject({ w: 320, h: 180 })
})

test('pointer handles resize, move and redraw the crop', async ({ page }) => {
  await openCrop(page, await quadrant(page, 200, 120))
  const frame = page.locator('.crop-frame')
  const box = await frame.boundingBox()
  expect(box).toBeTruthy()
  await page.mouse.move(box!.x + box!.width - 2, box!.y + box!.height - 2)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width * 0.7, box!.y + box!.height * 0.7)
  await page.mouse.up()
  const width = Number(await page.getByLabel('Width (px)').inputValue())
  const height = Number(await page.getByLabel('Height (px)').inputValue())
  expect(width).toBeLessThan(200)
  expect(height).toBeLessThan(120)
  await page.mouse.move(box!.x + box!.width * 0.35, box!.y + box!.height * 0.35)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width * 0.45, box!.y + box!.height * 0.4)
  await page.mouse.up()
  await page.locator('.crop-advanced summary').click()
  expect(Number(await page.getByLabel('X (px)').inputValue())).toBeGreaterThan(0)
  const result = await downloadCrop(page)
  expect(result.pixels.w).toBe(Number(await page.getByLabel('Width (px)').inputValue()))
  expect(result.pixels.h).toBe(Number(await page.getByLabel('Height (px)').inputValue()))
})

test('reset crop and start over restore the expected defaults', async ({ page }) => {
  await openCrop(page, await quadrant(page))
  await page.getByRole('radio', { name: '9:16' }).click()
  await page.getByLabel('Save as').selectOption('webp')
  await page.getByRole('button', { name: 'Rotate right' }).click()
  await page.getByRole('button', { name: 'Reset crop' }).click()
  await expect(page.getByRole('radio', { name: '16:9' })).toBeChecked()
  await expect(page.getByLabel('Save as')).toHaveValue('webp')
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'quad.png',
    mimeType: 'image/png',
    buffer: await quadrant(page),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Freeform' })).toBeChecked()
  await expect(page.getByLabel('Save as')).toHaveValue('png')
  await expect(page.getByLabel('Width (px)')).toHaveValue('40')
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.getByRole('radio', { name: 'Freeform' })).toBeChecked()
  await expect(page.getByLabel('Save as')).toHaveValue('png')
})

test('undo restores the previous crop and redo reapplies it', async ({ page }) => {
  await openCrop(page, await quadrant(page))
  await page.getByLabel('Width (px)').fill('20')
  await page.getByLabel('Width (px)').blur()
  await expect(page.getByLabel('Width (px)')).toHaveValue('20')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByLabel('Width (px)')).toHaveValue('40')
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(page.getByLabel('Width (px)')).toHaveValue('20')
  await page.getByLabel('Height (px)').fill('10')
  await page.getByLabel('Height (px)').blur()
  await page.getByRole('button', { name: 'Rotate right' }).click()
  await expect(page.getByLabel('Width (px)')).toHaveValue('10')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByLabel('Width (px)')).toHaveValue('20')
  await expect(page.getByLabel('Height (px)')).toHaveValue('10')
})

test('jpg and webp exports keep the selected crop size', async ({ page }) => {
  await openCrop(page, await quadrant(page))
  await setNumericCrop(page, { width: '20', height: '10', x: '0', y: '0' })
  await page.getByLabel('Save as').selectOption('jpeg')
  let result = await downloadCrop(page)
  expect(result.file.suggestedFilename()).toMatch(/\.jpg$/)
  expect(result.pixels).toMatchObject({ w: 20, h: 10 })
  expect(result.pixels.tl[0]).toBeGreaterThan(180)
  await page.getByLabel('Save as').selectOption('webp')
  result = await downloadCrop(page)
  expect(result.file.suggestedFilename()).toMatch(/\.webp$/)
  expect(result.pixels).toMatchObject({ w: 20, h: 10 })
})

test('exported png keeps the selected quadrant colours', async ({ page }) => {
  await openCrop(page, await quadrant(page))
  await setNumericCrop(page, { width: '20', height: '10', x: '20', y: '10' })
  const result = await downloadCrop(page)
  expect(result.pixels).toMatchObject({ w: 20, h: 10 })
  expect(result.file.suggestedFilename()).toMatch(/\.png$/)
  expect(result.pixels.tl[0]).toBeGreaterThan(200)
  expect(result.pixels.tl[1]).toBeGreaterThan(200)
  expect(result.pixels.br[0]).toBeGreaterThan(200)
  expect(result.pixels.br[1]).toBeGreaterThan(200)
})

/** Contrast of the badge text over a backdrop, after every ancestor opacity is applied. */
function badgeContrast(page: Page, backdrop: number[]) {
  return page.locator('.crop-badge').evaluate((badge, backdrop) => {
    const parse = (value: string) => {
      const [r = 0, g = 0, b = 0, a = 1] = value.match(/[\d.]+/g)!.map(Number)
      return [r, g, b, a] as const
    }
    let opacity = 1
    for (let el: Element | null = badge; el; el = el.parentElement) opacity *= Number(getComputedStyle(el).opacity)
    const style = getComputedStyle(badge)
    const over = (top: readonly number[], under: number[]) => under.map((c, i) => top[i]! * top[3]! + c * (1 - top[3]!))
    const group = (color: number[]) => color.map((c, i) => c * opacity + backdrop[i]! * (1 - opacity))
    const fill = over(parse(style.backgroundColor), backdrop)
    const text = over(parse(style.color), fill)
    const luminance = (color: number[]) => {
      const [r, g, b] = color.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    const a = luminance(group(text))
    const b = luminance(group(fill))
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  }, backdrop)
}

for (const viewport of [{ width: 1348, height: 1000 }, { width: 390, height: 844 }]) {
  test('the dimension badge keeps its text contrast at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openCrop(page, await solid(page, 400, 300, '#ffffff'), 'white.png')
    const badge = page.locator('.crop-badge')
    await expect(badge).toHaveText('400 × 300 px')

    const check = async (state: string) => {
      for (const theme of ['light', 'dark']) {
        await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme)
        for (const backdrop of [[255, 255, 255], [0, 0, 0], [255, 255, 0], [0, 255, 255], [237, 237, 238]]) {
          expect(await badgeContrast(page, backdrop), [state, theme, backdrop].join(' / ')).toBeGreaterThanOrEqual(7)
        }
        const results = await runAxe(page, { runOnly: { type: 'rule', values: ['color-contrast'] } })
        const nodes = results.violations.flatMap((rule) => rule.nodes.map((node) => node.html))
        expect(nodes.filter((html) => html.includes('crop-badge')), [state, theme].join(' / ')).toEqual([])
      }
    }
    await expect(badge).not.toHaveClass(/active/)
    await check('inactive')

    const box = (await page.locator('.crop-frame').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 4, box.y + box.height / 2)
    await expect(badge).toHaveClass(/active/)
    await check('active')
    await page.mouse.up()
  })
}
