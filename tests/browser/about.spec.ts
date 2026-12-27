import { test, expect } from './ready'
import { runAxe } from './accessible-names'
import { owner } from '../../app/config/owner'
import { pages } from '../../app/config/pages'
import tools from '../../app/config/tools.json' with { type: 'json' }

const widths = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]

test('About page explains the project and links to every destination', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))
  await page.goto('/about/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('About PixPrepKit')
  const doc = page.locator('.legal-doc')
  await expect(doc.getByRole('heading', { level: 2 })).toHaveCount(6)
  await expect(doc).toContainText('I’m Akshat Trivedi, a software engineer and the creator of PixPrepKit')
  await expect(doc).not.toContainText(/open.source|last updated/i)
  await expect(doc.getByRole('navigation')).toHaveCount(0)
  const links: [string, string][] = [
    ['akshattrivedi.dev', 'https://akshattrivedi.dev/'],
    ['PixPrepKit GitHub repository', 'https://github.com/akshat-triv/PixPrepKit'],
    ['open an issue on GitHub', 'https://github.com/akshat-triv/PixPrepKit/issues'],
    [owner.email, 'mailto:akshattriv.iit@gmail.com'],
    ['Privacy Policy', '/privacy-policy/'],
    ['Terms of Use', '/terms-of-use/'],
    ['Explore all tools', '/#tools'],
    ...tools.map((tool): [string, string] => [tool.name, '/' + tool.slug + '/']),
  ]
  for (const [name, href] of links) await expect(doc.getByRole('link', { name, exact: true })).toHaveAttribute('href', href)
  await expect(doc.getByRole('link')).toHaveCount(links.length)
  for (const tool of tools) {
    await doc.getByRole('link', { name: tool.name, exact: true }).click()
    await expect(page).toHaveURL('/' + tool.slug + '/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(tool.name)
    await page.goBack()
    await expect(page).toHaveURL('/about/')
  }
  await page.locator('.back-tools').click()
  await expect(page).toHaveURL('/#tools')
  expect(problems).toEqual([])
})

test('footer opens About from every page and updates metadata', async ({ page }) => {
  test.setTimeout(60_000)
  for (const path of ['/', ...tools.map((tool) => '/' + tool.slug + '/'), '/privacy-policy/', '/terms-of-use/']) {
    await page.goto(path)
    await page.getByRole('contentinfo').getByRole('link', { name: 'About', exact: true }).click()
    await expect(page).toHaveURL('/about/')
    await expect(page).toHaveTitle(pages['/about']!.title)
    for (const selector of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) {
      await expect(page.locator(selector)).toHaveCount(1)
      await expect(page.locator(selector)).toHaveAttribute('content', pages['/about']!.description)
    }
  }
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('About PixPrepKit')
  await page.goBack()
  await expect(page).toHaveURL('/terms-of-use/')
  await page.goForward()
  await expect(page).toHaveURL('/about/')
})

test('About content is readable without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL })
  const page = await context.newPage()
  await page.goto('/about/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('About PixPrepKit')
  await expect(page.getByRole('link', { name: owner.email })).toBeVisible()
  await context.close()
})

for (const theme of ['light', 'dark']) {
  test('About page and footer fit every width in ' + theme + ' mode', async ({ page }) => {
    test.setTimeout(90_000)
    await page.goto('/about/')
    if (theme === 'dark') {
      await page.getByRole('button', { name: 'Switch to dark mode' }).click()
      await page.reload()
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    }
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth), 'overflow at ' + width).toBe(width)
      const boxes = await page.locator('footer .legal a').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()))
      expect(new Set(boxes.map((box) => Math.round(box.y))).size, 'footer rows at ' + width).toBe(1)
      expect(Math.abs((boxes[1]!.left - boxes[0]!.right) - (boxes[2]!.left - boxes[1]!.right))).toBeLessThan(1)
    }
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      const results = await runAxe(page, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      expect(results.violations.map((rule) => rule.id + ': ' + rule.nodes.map((node) => node.html).join(' '))).toEqual([])
    }
  })
}

test('footer links wrap when text is doubled on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/about/')
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  expect(await page.locator('footer').evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  const last = await page.locator('footer .legal a').last().boundingBox()
  expect(last!.x + last!.width).toBeLessThanOrEqual(320)
})
