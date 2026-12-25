import { test as base, expect, type Page } from '@playwright/test'

async function waitForApp(page: Page) {
  if (page.url().includes('__reference.html')) return
  await page.locator('html[data-app="ready"]').waitFor({ state: 'attached' })
}

export const test = base.extend({
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page)
    const reload = page.reload.bind(page)
    page.goto = async (url, options) => {
      const response = await goto(url, options)
      await waitForApp(page)
      return response
    }
    page.reload = async (options) => {
      const response = await reload(options)
      await waitForApp(page)
      return response
    }
    await use(page)
  },
})

export { expect }
export type { Page }
