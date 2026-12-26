import { test, expect, type Page } from './ready'
import { compressAndDownload } from './compress-flow'
import { pageOgImage, pages } from '../../app/config/pages'
import tools from '../../app/config/tools.json' with { type: 'json' }

const routes = ['/', ...tools.map((tool) => '/' + tool.slug), '/privacy-policy', '/terms-of-use']

test('eleven routes share header, footer and a working tools menu', async ({ page }) => {
  for (const route of routes) {
    await page.goto(route)
    await expect(page.getByRole('link', { name: 'PixPrepKit', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    const expectedOg = pageOgImage(route).path
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', expectedOg)
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', expectedOg)
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image')
    await expect(page.locator('link[rel="icon"][href="/favicon.svg"]')).toHaveAttribute('type', 'image/svg+xml')
    await expect(page.locator('link[rel="icon"][href="/favicon-32x32.png"]')).toHaveAttribute('type', 'image/png')
    await expect(page.locator('link[rel="icon"][href="/favicon-32x32.png"]')).toHaveAttribute('sizes', '32x32')
    await expect(page.locator('link[rel="icon"][href="/favicon-16x16.png"]')).toHaveAttribute('type', 'image/png')
    await expect(page.locator('link[rel="icon"][href="/favicon-16x16.png"]')).toHaveAttribute('sizes', '16x16')
    await expect(page.locator('link[rel="shortcut icon"]')).toHaveAttribute('href', '/favicon.ico')
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/apple-touch-icon.png')
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('sizes', '180x180')
    await expect(page.locator('link[href="/assets/favicon-32.png"]')).toHaveCount(0)
    await expect(page.locator('link[href="/assets/mark.svg"]')).toHaveCount(0)
    await expect(page.locator('link[href="/favicon-96x96.png"]')).toHaveCount(0)
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Privacy Policy' })).toBeVisible()
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Terms of Use' })).toBeVisible()
    await page.getByRole('button', { name: 'Tools' }).click()
    await expect(page.locator('#menu').getByRole('link', { name: 'Compress Image' })).toBeVisible()
    await page.keyboard.press('Escape')
  }
})

test('related links, missing route and phone width stay usable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/compress-image')
  await page.getByRole('navigation', { name: 'Related tools' }).getByRole('link', { name: 'Resize Image' }).click()
  await expect(page).toHaveURL('/resize-image/')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Resize Image' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const missing = await page.goto('/not-a-tool')
  expect(missing?.status()).toBe(404)
  await expect(page.getByRole('link', { name: 'PixPrepKit' })).toBeVisible()
})

async function expectLandingInfo(page: Page) {
  await expect(page.getByRole('heading', { level: 2, name: 'Common questions' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Related tools' })).toBeVisible()
  await expect(page.locator('.tool-guidance')).toBeVisible()
}

test('tool landing guidance, faq and related cards stay visible while editing', async ({ page }) => {
  await page.goto('/compress-image')
  await expect(page.getByRole('heading', { level: 2, name: 'Which setting should I use?' })).toBeVisible()
  await expectLandingInfo(page)
  const first = page.locator('.faq-item').first()
  await expect(first).not.toHaveAttribute('open', '')
  await first.locator('summary').click()
  await expect(first).toHaveAttribute('open', '')
  await page.locator('.faq-item').nth(1).locator('summary').click()
  await expect(page.locator('.faq-item[open]')).toHaveCount(2)
  await first.locator('summary').press('Enter')
  await expect(first).not.toHaveAttribute('open', '')
  await expect(page.locator('.faq-item').nth(1)).toHaveAttribute('open', '')
  await expect(page.getByRole('navigation', { name: 'Related tools' }).getByRole('link', { name: 'Convert Image' })).toBeVisible()
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('#preview')).toBeVisible()
  await expectLandingInfo(page)
  await expect(page.locator('.faq-item').nth(1)).toHaveAttribute('open', '')
  const download = compressAndDownload(page)
  await download
  await expect(page.locator('.result')).toBeVisible()
  await expectLandingInfo(page)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await expectLandingInfo(page)
})

test('trailing slash routes support direct loads, client navigation and history', async ({ page }) => {
  const slashRoutes = ['/', ...tools.map((tool) => '/' + tool.slug + '/'), '/privacy-policy/', '/terms-of-use/']
  for (const route of slashRoutes) {
    const response = await page.goto(route)
    expect(response?.ok()).toBeTruthy()
    await expect(page).toHaveURL(route)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    const hrefs = await page.locator('a[href^="/"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href') || ''))
    for (const href of hrefs) {
      const path = href.split('?')[0]!.split('#')[0]!
      if (!path || path === '/' || /\.[a-z0-9]+$/i.test(path) || path.startsWith('/_nuxt/') || path.startsWith('/assets/')) continue
      expect(path.endsWith('/'), href).toBe(true)
    }
  }
  await page.goto('/')
  await page.locator('.tool-grid').getByText('Compress Image', { exact: true }).click()
  await expect(page).toHaveURL('/compress-image/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy Policy' }).click()
  await expect(page).toHaveURL('/privacy-policy/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Terms of Use' }).click()
  await expect(page).toHaveURL('/terms-of-use/')
  await page.goBack()
  await expect(page).toHaveURL('/privacy-policy/')
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL('/compress-image/')
  await expect(page.getByRole('heading', { level: 1, name: 'Compress Image' })).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL('/privacy-policy/')
  await page.goto('/privacy-policy/')
  await page.locator('.legal-toc').getByRole('link', { name: 'Analytics and your choices' }).click()
  await expect(page).toHaveURL('/privacy-policy/#analytics')
})

test('client navigation updates page metadata', async ({ page }) => {
  const expectMeta = async (key: keyof typeof pages) => {
    const { title, description } = pages[key]!
    const og = pageOgImage(key)
    await expect(page).toHaveTitle(title)
    for (const selector of ['meta[property="og:title"]', 'meta[name="twitter:title"]'])
      await expect(page.locator(selector)).toHaveAttribute('content', title)
    for (const selector of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]'])
      await expect(page.locator(selector)).toHaveAttribute('content', description)
    for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]'])
      await expect(page.locator(selector)).toHaveAttribute('content', og.path)
  }
  await page.goto('/')
  await expectMeta('/')
  await page.locator('.tool-grid').getByText('Remove Background', { exact: true }).click()
  await expect(page).toHaveURL('/remove-background/')
  await expectMeta('/remove-background')
  await page.goBack()
  await expectMeta('/')
})

test('every tool keeps landing sections visible after sample and reset', async ({ page }) => {
  for (const tool of tools) {
    await page.goto('/' + tool.slug)
    await expectLandingInfo(page)
    await page.getByRole('button', { name: /Try .*sample/ }).click()
    await expect(page.locator('#preview, .item').first()).toBeVisible()
    await expectLandingInfo(page)
    await page.getByRole('button', { name: 'Start over' }).click()
    await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
    await expectLandingInfo(page)
  }
})
