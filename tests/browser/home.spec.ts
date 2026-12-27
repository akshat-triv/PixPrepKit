import { test, expect } from './ready'
import tools from '../../app/config/tools.json' with { type: 'json' }

for (const width of [320, 390, 768, 1348]) {
  test('approved homepage geometry at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    const geometry = async (url: string) => {
      await page.goto(url)
      await page.evaluate(() => document.fonts.ready.then(() => true))
      await expect(page.locator('.tool')).toHaveCount(8)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(await page.evaluate(() => [...document.images].every((i) => i.naturalWidth > 0))).toBe(true)
      return page
        .locator('.brand, .hero h1, .hero p, .start .primary, .art, .tool, .section-head, footer')
        .evaluateAll((nodes) =>
          nodes.map((node) => {
            const { x, y, width, height } = node.getBoundingClientRect()
            return [x, y, width, height]
          }),
        )
    }
    const reference = await geometry('/__reference.html')
    const actual = await geometry('/')
    expect(actual.length).toBe(reference.length)
    actual.forEach((row, i) =>
      row.forEach((num, j) => {
        expect(
          Math.abs(num - reference[i]![j]!),
          'Element ' + i + ' coordinate ' + j,
        ).toBeLessThanOrEqual(2)
      }),
    )
  })
}
test('home controls and keyboard navigation', async ({ page }) => {
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('List view').click()
  await expect(page.locator('.tool-grid')).toHaveClass(/list/)
  await button('Grid view').click()
  await button('Toggle the sample image background').click()
  await expect(button('Toggle the sample image background')).toHaveAttribute('aria-pressed', 'true')
  await button('Show next sample photo').click()
  await expect(page.locator('.front img')).toHaveAttribute('src', '/assets/print-2.webp')
  await button('Switch to dark mode').click()
  await page.reload()
  await expect(button('Switch to light mode')).toBeVisible()
  await button('Tools').click()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(button('Tools')).toBeFocused()
  await button('How it works').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
test('chosen file reaches resize once without upload', async ({ page }) => {
  const leak: string[] = []
  page.on('request', (r) => {
    if (
      r.method() !== 'GET' ||
      r.url().includes('print-1.webp') ||
      !r.url().startsWith('http://127.0.0.1:4178/')
    ) {
      if (!r.url().startsWith('blob:') && !r.url().startsWith('data:')) leak.push(r.method())
    }
  })
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open image' }).click()
  await (await chooser).setFiles('public/assets/print-1.webp')
  await page.getByRole('dialog').getByText('Resize Image').click()
  await page.getByLabel('Width (px)').fill('320')
  await expect(page.getByLabel('Height (px)')).toHaveValue('320')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Open image' })).toBeVisible()
  expect(leak).toEqual([])
})
for (const t of tools) {
  test(t.slug + ' opens, exports and resets', async ({ page }) => {
    if (t.slug === 'compress-image') test.setTimeout(120_000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('/')
    await page.locator('.tool-grid').getByText(t.name, { exact: true }).click()
    await expect(page).toHaveURL('/' + t.slug + '/')
    await page.reload()
    await page.getByRole('button', { name: /Try .*sample/ }).click()
    if (t.slug === 'compress-image') {
      await page.getByRole('button', { name: /^Compress/ }).click()
      await expect(page.locator('.result').first()).toBeVisible({ timeout: 90_000 })
    }
    const download = page.waitForEvent('download')
    if (t.slug === 'compress-image') await page.locator('form.controls button.primary').click()
    else if (t.slug === 'crop-image') await page.getByRole('button', { name: 'Download cropped image' }).click()
    else await page.getByRole('button', { name: 'Download', exact: true }).click()
    const file = await download
    expect(await file.failure()).toBeNull()
    const buffer = await (await import('node:fs/promises')).readFile(await file.path())
    expect(buffer.byteLength).toBeGreaterThan(100)
    const sig = buffer.subarray(0, 4).toString('hex')
    if (t.slug === 'image-to-pdf') expect(sig).toBe('25504446')
    else expect(['89504e47', 'ffd8ffe0', 'ffd8ffe1', '52494646']).toContain(sig)
    await page.getByRole('button', { name: 'Start over' }).click()
    await expect(page.locator('#preview')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

for (const { name, viewport, scale, photo, limit } of [
  { name: 'phone', viewport: { width: 390, height: 844 }, scale: 3, photo: 160, limit: 90_000 },
  { name: 'desktop', viewport: { width: 1348, height: 1000 }, scale: 1, photo: 288, limit: 130_000 },
  { name: 'retina desktop', viewport: { width: 1348, height: 1000 }, scale: 2, photo: 400, limit: 180_000 },
]) {
  test('homepage images fit a ' + name + ' screen', async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: scale, baseURL: 'http://127.0.0.1:4178' })
    const page = await context.newPage()
    const images = new Map<string, number>()
    page.on('requestfinished', async (request) => {
      const path = new URL(request.url()).pathname
      if (path.endsWith('.webp')) images.set(path, (await (await request.response())!.body()).length)
    })
    await page.goto('/', { waitUntil: 'networkidle' })
    const sharpness = await page.locator('.art img, .tool img').evaluateAll((nodes) =>
      (nodes as HTMLImageElement[]).map((img) => {
        const source = Number(/decor\/.*-(\d+)\.webp$/.exec(img.currentSrc)?.[1] || 160)
        return { src: new URL(img.currentSrc).pathname, ratio: source / (img.offsetWidth * devicePixelRatio) }
      }),
    )
    expect(sharpness).toHaveLength(11)
    for (const { src, ratio } of sharpness) expect(ratio, src).toBeGreaterThanOrEqual(0.95)
    expect(sharpness.slice(0, 3).map((image) => image.src)).toEqual(
      ['print-2', 'print-0', 'mandarin'].map((file) => '/assets/decor/' + file + '-' + photo + '.webp'),
    )
    expect(images.size).toBe(11)
    expect([...images.values()].reduce((sum, bytes) => sum + bytes, 0)).toBeLessThan(limit)

    // The dialog and the menu reuse the card icons.
    await page.locator('input[type=file]').setInputFiles('public/assets/print-1.webp')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Tools', exact: true }).click()
    await page.waitForLoadState('networkidle')
    expect(images.size).toBe(11)
    await context.close()
  })
}
