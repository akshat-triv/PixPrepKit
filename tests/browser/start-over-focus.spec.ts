import { test, expect, type Page } from './ready'
import tools from '../../app/config/tools.json' with { type: 'json' }
import { pngBytes } from '../unit/fixtures'

const pick = (page: Page) => page.getByRole('button', { name: /^Open images?$/ })
const sample = (page: Page) => page.getByRole('button', { name: /^Try .*sample/ })
const startOver = (page: Page) => page.getByRole('button', { name: 'Start over' })

async function open(page: Page, slug: string) {
  await page.goto('/' + slug + '/')
  const choosers: unknown[] = []
  page.on('filechooser', (chooser) => choosers.push(chooser))
  return choosers
}

async function loadSample(page: Page) {
  await sample(page).click()
  await expect(startOver(page)).toBeVisible()
  await expect(page.locator('#preview')).toBeVisible()
}

/** Safari only moves to buttons with Option+Tab unless the user changes a system setting. */
const tab = (page: Page) =>
  page.keyboard.press(page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab')

async function tabTo(page: Page) {
  for (let step = 0; step < 150; step++) {
    if (await startOver(page).evaluate((node) => node === document.activeElement)) return
    await tab(page)
  }
  throw new Error('Start over was not reachable with Tab')
}

for (const { slug } of tools) {
  test('Start over returns focus to the picker in ' + slug, async ({ page }) => {
    const choosers = await open(page, slug)
    await expect(pick(page)).not.toBeFocused()

    for (const key of ['Enter', 'Space', 'Enter']) {
      await loadSample(page)
      await tabTo(page)
      await page.keyboard.press(key)
      await expect(page.locator('#preview')).toHaveCount(0)
      await expect(pick(page)).toBeFocused()
      await expect(pick(page)).toBeInViewport()
      expect(await pick(page).evaluate((node) => node.matches(':focus-visible'))).toBe(true)
      await tab(page)
      await expect(sample(page)).toBeFocused()
    }

    await loadSample(page)
    await startOver(page).click()
    await expect(pick(page)).toBeFocused()
    expect(choosers).toEqual([])
  })

  test('a failed upload can be retried and Start over still works in ' + slug, async ({ page }) => {
    await open(page, slug)
    const input = page.locator('input[type=file]').first()
    await input.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(8, 8, { truncate: true })) })
    await expect(page.locator('#notice, #queue .error').first()).toBeVisible()
    if (await startOver(page).count()) await startOver(page).click()
    await input.setInputFiles({ name: 'ok.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(8, 8)) })
    await expect(startOver(page)).toBeVisible()
    await startOver(page).click()
    await expect(pick(page)).toBeFocused()
  })
}

test('late work from the discarded session does not take focus back', async ({ page }) => {
  await page.route('**/assets/mandarin.webp', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    await route.continue()
  })
  await open(page, 'remove-background')
  await loadSample(page)
  await startOver(page).click()
  await expect(pick(page)).toBeFocused()
  await tab(page)
  await expect(sample(page)).toBeFocused()
  await page.waitForTimeout(500)
  await expect(sample(page)).toBeFocused()
})

test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  for (const { slug } of tools) {
    test('tapping Start over focuses the picker in ' + slug, async ({ page }) => {
      const choosers = await open(page, slug)
      await sample(page).tap()
      await expect(page.locator('#preview')).toBeVisible()
      await startOver(page).tap()
      await expect(pick(page)).toBeFocused()
      await expect(pick(page)).toBeInViewport()
      expect(choosers).toEqual([])
    })
  }
})
