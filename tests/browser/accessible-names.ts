import { createRequire } from 'node:module'
import type { AxeResults, RunOptions } from 'axe-core'
import { expect, type Page } from './ready'

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')

export async function runAxe(page: Page, options: RunOptions): Promise<AxeResults> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: axePath })
  return page.evaluate(
    (settings) => (window as unknown as { axe: { run: (root: Document, options: unknown) => Promise<AxeResults> } }).axe.run(document, settings),
    options,
  )
}

/** The rule is experimental in axe-core, so it only runs when it is requested by name. */
async function axeNameMismatches(page: Page) {
  const results = await runAxe(page, { runOnly: { type: 'rule', values: ['label-content-name-mismatch'] } })
  return results.violations.flatMap((rule) => rule.nodes.map((node) => 'axe: ' + node.html))
}

/**
 * Compares the names Chromium computes with the text on screen. This also covers
 * form fields, which the axe rule does not check. Single letters such as B for
 * bold are symbols rather than labels, so they are skipped.
 */
async function treeNameMismatches(page: Page) {
  const roles = ['button', 'link', 'tab', 'radio', 'checkbox', 'slider', 'textbox', 'spinbutton', 'combobox', 'ColorWell', 'DisclosureTriangle']
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('DOM.enable')
    const { nodes } = await session.send('Accessibility.getFullAXTree')
    const found: string[] = []
    let checked = 0
    for (const node of nodes) {
      if (node.ignored || !node.backendDOMNodeId || !roles.includes(String(node.role?.value))) continue
      const { object } = await session.send('DOM.resolveNode', { backendNodeId: node.backendDOMNodeId })
      const { result } = await session.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        returnByValue: true,
        functionDeclaration: `function () {
          if (!(this instanceof HTMLElement)) return ''
          if (!this.matches('input, select, textarea')) return this.innerText
          // A label that wraps an output before its input belongs to the output.
          const label = (this.labels && this.labels[0]) || this.closest('label')
          if (!label) return ''
          const copy = label.cloneNode(true)
          copy.querySelectorAll('input, select, textarea, output, [aria-hidden=true]').forEach((child) => child.remove())
          return copy.textContent
        }`,
      })
      checked++
      const squash = (value: unknown) => String(value ?? '').replace(/\s+/g, '').toLowerCase()
      const visible = squash(result.value)
      const name = String(node.name?.value ?? '')
      if (visible.length > 1 && !squash(name).includes(visible)) {
        found.push('tree: "' + String(result.value).replace(/\s+/g, ' ').trim() + '" is named "' + name + '"')
      }
    }
    expect(checked).toBeGreaterThan(0)
    return found
  } finally {
    await session.detach()
  }
}

export async function nameMismatches(page: Page) {
  return [...(await axeNameMismatches(page)), ...(await treeNameMismatches(page))]
}

/** Checks the current state in light and dark mode at desktop and mobile widths. */
export async function expectNamesMatch(page: Page, state: string) {
  await page.locator('details').evaluateAll((nodes) => nodes.forEach((node) => ((node as HTMLDetailsElement).open = true)))
  const original = page.viewportSize()!
  const theme = await page.evaluate(() => document.documentElement.dataset.theme)
  for (const viewport of [{ width: 1348, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    for (const mode of ['light', 'dark']) {
      await page.evaluate((value) => (document.documentElement.dataset.theme = value), mode)
      expect.soft(await nameMismatches(page), [state, viewport.width, mode].join(' / ')).toEqual([])
    }
  }
  await page.setViewportSize(original)
  await page.evaluate((value) => {
    if (value) document.documentElement.dataset.theme = value
    else delete document.documentElement.dataset.theme
  }, theme)
}
