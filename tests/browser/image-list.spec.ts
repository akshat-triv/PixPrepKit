import { test, expect, type Page } from './ready'
import { pngBytes } from '../unit/fixtures'

async function openTool(page: Page, path: string) {
  await page.goto(path)
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
}

test('shared image rows keep thumbnail size, names and actions aligned', async ({ page }) => {
  const files = [
    { name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(40, 20)) },
    { name: 'tall.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(20, 40)) },
    { name: 'same.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(16, 16)) },
  ]
  for (const path of ['/convert-image', '/resize-image', '/image-to-pdf', '/combine-images']) {
    await page.setViewportSize({ width: 1024, height: 900 })
    await openTool(page, path)
    await page.locator('input[type=file]').setInputFiles(files)
    await expect(page.locator('.image-list-row')).toHaveCount(3)
    const thumbs = await page.locator('.image-list-thumb').evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect()
        return { w: Math.round(box.width), h: Math.round(box.height) }
      }),
    )
    expect(thumbs.every((thumb) => thumb.w === 46 && thumb.h === 46)).toBe(true)
    await expect(page.locator('.image-list-name')).toHaveText(['wide.png', 'tall.png', 'same.png'])
    await expect(page.locator('.image-list-meta').first()).toContainText('×')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  }
})

test('duplicate filenames stay distinguishable and long names do not overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await openTool(page, '/convert-image')
  const longName = 'very-long-travel-photo-from-the-alps-and-a-festival-weekend-in-the-mountains.png'
  await page.locator('input[type=file]').setInputFiles([
    { name: 'same.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10)) },
    { name: 'same.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(14, 11)) },
    { name: longName, mimeType: 'image/png', buffer: Buffer.from(pngBytes(18, 12)) },
  ])
  await expect(page.getByRole('button', { name: /^same\.png .*Preview image \(1\)$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^same\.png .*Preview image \(2\)$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remove ' + longName })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.getByRole('button', { name: /^same\.png .*Preview image \(2\)$/ }).click()
  await expect(page.locator('.image-list-row.selected')).toContainText('same.png')
})

test('reorder and remove stay keyboard accessible on a page list', async ({ page }) => {
  await openTool(page, '/image-to-pdf')
  await page.locator('input[type=file]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(16, 12)) },
    { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(18, 10)) },
  ])
  await expect(page.getByRole('button', { name: 'Move page 1 up, a.png' })).toBeDisabled()
  await page.getByRole('button', { name: 'Move page 1 down, a.png' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.image-list-name')).toHaveText(['b.png', 'a.png'])
  await page.getByRole('button', { name: 'Remove page 1, b.png' }).click()
  await expect(page.locator('.image-list-row')).toHaveCount(1)
  await expect(page.locator('.image-list-drag')).toHaveCount(0)
})
