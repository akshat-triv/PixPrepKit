import { readFile } from 'node:fs/promises'
import { test as base, expect, type Page } from './ready'

/** [colour, x, y, width, height]. A null colour leaves the canvas transparent. */
type Block = [string, number, number, number, number]
interface Scene {
  width: number
  height: number
  background: string | null
  blocks: Block[]
  type?: 'image/png' | 'image/webp'
}
interface MaskProbe {
  posts: number
  hold: boolean
  held: (() => void)[]
}
declare global {
  interface Window {
    maskProbe: MaskProbe
  }
}

const ORANGE = [255, 102, 0, 255]
const CLEAR = [0, 0, 0, 0]
const WHITE = [255, 255, 255, 255]

/** Counts mask worker requests, and can keep them pending. */
function installProbe() {
  const probe: MaskProbe = { posts: 0, hold: false, held: [] }
  window.maskProbe = probe
  const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const data = args[0]
    if (!data || typeof data !== 'object' || !('scope' in data)) return post.apply(this, args)
    probe.posts++
    if (probe.hold) probe.held.push(() => post.apply(this, args))
    else post.apply(this, args)
  } as typeof Worker.prototype.postMessage
}

const test = base.extend<{ guard: undefined }>({
  guard: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.addInitScript(installProbe)
      await use(undefined)
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})

function subject(background: string | null = '#ffffff', extra: Block[] = []): Scene {
  return { width: 800, height: 600, background, blocks: [['#ff6600', 200, 150, 400, 300], ...extra] }
}

async function draw(page: Page, scene: Scene) {
  const made = await page.evaluate(async (s) => {
    const canvas = document.createElement('canvas')
    canvas.width = s.width
    canvas.height = s.height
    const ctx = canvas.getContext('2d')!
    if (s.background) {
      ctx.fillStyle = s.background
      ctx.fillRect(0, 0, s.width, s.height)
    }
    for (const [colour, x, y, w, h] of s.blocks) {
      ctx.fillStyle = colour
      ctx.fillRect(x, y, w, h)
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), s.type ?? 'image/png', 1),
    )
    return { type: blob.type, url: await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.readAsDataURL(blob)
    }) }
  }, scene)
  return { type: made.type, buffer: Buffer.from(made.url.split(',')[1]!, 'base64') }
}

async function choose(page: Page, scene: Scene, name = 'subject') {
  const { type, buffer } = await draw(page, scene)
  await page.locator('input[type=file]').first().setInputFiles({
    name: `${name}.${type === 'image/webp' ? 'webp' : 'png'}`,
    mimeType: type,
    buffer,
  })
  await expect(page.getByText(`${scene.width} × ${scene.height} px`).first()).toBeVisible()
  return type
}

const open = (page: Page) => page.goto('/remove-background/')
const manual = (page: Page) => page.getByRole('tab', { name: 'Manual' }).click()
const auto = (page: Page) => page.getByRole('tab', { name: 'Auto' }).click()
const posts = (page: Page) => page.evaluate(() => window.maskProbe.posts)
const downloadButton = (page: Page) => page.getByRole('button', { name: 'Download', exact: true })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo (Ctrl+Z)' })
const redo = (page: Page) => page.getByRole('button', { name: 'Redo (Ctrl+Shift+Z)' })

const hold = (page: Page) => page.evaluate(() => {
  window.maskProbe.hold = true
})
const waitHeld = (page: Page) => page.waitForFunction(() => window.maskProbe.held.length > 0)
const release = (page: Page) => page.evaluate(() => {
  window.maskProbe.hold = false
  for (const send of window.maskProbe.held.splice(0)) send()
})

async function save(page: Page, action = () => downloadButton(page).click()) {
  const pending = page.waitForEvent('download')
  await action()
  return readFile(await (await pending).path())
}

/** Decoded pixels: a hash of the whole image plus the requested points. */
async function pixels(page: Page, buffer: Buffer | null, points: [number, number][] = []) {
  return page.evaluate(async ({ data, at }) => {
    let canvas: HTMLCanvasElement
    if (data) {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes]))
      canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    } else {
      canvas = document.querySelector<HTMLCanvasElement>('#preview')!
    }
    const { width, height } = canvas
    const rgba = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
    let hash = 2166136261
    for (let i = 0; i < rgba.length; i++) hash = Math.imul(hash ^ rgba[i]!, 16777619)
    return { width, height, hash, at: at.map(([x, y]) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)]) }
  }, { data: buffer && buffer.toString('base64'), at: points })
}

async function exported(page: Page, points: [number, number][] = []) {
  return pixels(page, await save(page), points)
}

test('entering Manual applies the default mask, and identical settings give identical pixels', async ({ page }) => {
  const ai: string[] = []
  page.on('request', (request) => {
    if (/u2netp|ort-wasm/.test(request.url())) ai.push(request.url())
  })
  await open(page)
  await choose(page, subject())
  await manual(page)

  const first = await exported(page, [[0, 0], [799, 599], [100, 300], [200, 150], [400, 300], [599, 449]])
  expect(first).toMatchObject({ width: 800, height: 600 })
  expect(first.at).toEqual([CLEAR, CLEAR, CLEAR, ORANGE, ORANGE, ORANGE])
  expect(await posts(page)).toBe(1)
  // The automatic mask is a starting point, so it adds no history entry.
  await expect(undo(page)).toBeDisabled()
  await expect.poll(async () => (await pixels(page, null)).hash).toBe(first.hash)

  const tolerance = page.getByRole('slider', { name: 'Tolerance' })
  await expect(tolerance).toHaveValue('12')
  await tolerance.fill('13')
  await tolerance.fill('12')
  expect((await exported(page)).hash).toBe(first.hash)
  await expect.poll(async () => (await pixels(page, null)).hash).toBe(first.hash)
  expect(ai).toEqual([])
  expect(page.workers().filter((worker) => worker.url().includes('bg-ai'))).toEqual([])
})

test('edge removal keeps an enclosed region and global removal clears it', async ({ page }) => {
  await open(page)
  await choose(page, subject('#ffffff', [['#ffffff', 350, 250, 100, 100]]))
  await manual(page)
  expect((await exported(page, [[0, 0], [400, 300], [250, 200]])).at).toEqual([CLEAR, WHITE, ORANGE])
  await page.getByLabel('Removal method').selectOption('global')
  expect((await exported(page, [[0, 0], [400, 300], [250, 200]])).at).toEqual([CLEAR, CLEAR, ORANGE])
})

for (const [name, hex, rgba] of [
  ['white', '#ffffff', WHITE],
  ['black', '#000000', [0, 0, 0, 255]],
  ['blue', '#3366cc', [51, 102, 204, 255]],
] as const) {
  test(`${name} background is removed only when the colour matches`, async ({ page }) => {
    await open(page)
    await choose(page, subject(hex))
    await manual(page)
    const colour = page.getByLabel('Remove colour HEX')
    if (hex === '#ffffff') {
      expect((await exported(page, [[0, 0]])).at).toEqual([CLEAR])
      await colour.fill('#00ff00')
    } else {
      await expect(page.locator('#status')).toHaveText('No background pixels matched.')
    }
    expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([rgba, ORANGE])
    await colour.fill(hex)
    expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([CLEAR, ORANGE])
  })
}

for (const type of ['image/png', 'image/webp'] as const) {
  test(`existing transparency survives the initial mask (${type})`, async ({ page, browserName }) => {
    await open(page)
    const scene = subject(null, [['rgba(0, 0, 255, 0.5)', 20, 20, 100, 100], ['#ffffff', 700, 0, 100, 100]])
    const made = await choose(page, { ...scene, type })
    test.skip(made !== type, 'This browser cannot encode WebP.')
    await manual(page)
    // Playwright's Firefox emits no download event for WebP, so it exports the WebP upload as PNG.
    const format = type === 'image/webp' && browserName !== 'firefox' ? 'webp' : 'png'
    await page.getByLabel('Save as').selectOption(format)
    const out = await exported(page, [[0, 0], [150, 300], [70, 70], [400, 300], [750, 50]])
    expect(out.at[0]![3]).toBe(0)
    expect(out.at[1]![3]).toBe(0)
    expect(Math.abs(out.at[2]![3]! - 128)).toBeLessThanOrEqual(1)
    expect(out.at[3]![3]).toBe(255)
    expect(out.at[4]![3]).toBe(0)
  })
}

test('an AI mask and brush edits survive mode switches with working history', async ({ page }) => {
  test.setTimeout(90000)
  await open(page)
  await choose(page, subject())
  await page.getByRole('button', { name: 'Remove background' }).click()
  await expect(undo(page)).toBeEnabled({ timeout: 60000 })
  const ai = await exported(page)

  await page.getByRole('button', { name: 'Erase brush (B)' }).click()
  const box = (await page.locator('#preview').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  const edited = await exported(page, [[400, 300]])
  expect(edited.at).toEqual([CLEAR])

  await manual(page)
  expect((await exported(page)).hash).toBe(edited.hash)
  await auto(page)
  await manual(page)
  expect((await exported(page)).hash).toBe(edited.hash)
  expect(await posts(page)).toBe(0)

  await undo(page).click()
  expect((await exported(page)).hash).toBe(ai.hash)
  await auto(page)
  await manual(page)
  await redo(page).click()
  expect((await exported(page)).hash).toBe(edited.hash)

  // Undoing everything leaves the AI result available to redo.
  await undo(page).click()
  await undo(page).click()
  await auto(page)
  await manual(page)
  await redo(page).click()
  expect((await exported(page)).hash).toBe(ai.hash)
  expect(await posts(page)).toBe(0)
})

test('Switch to Manual after an AI failure applies the mask and stays editable', async ({ page }) => {
  await page.route('**/assets/models/u2netp-v1.onnx', (route) => route.abort('failed'))
  await open(page)
  await choose(page, subject())
  await page.getByRole('button', { name: 'Remove background' }).click()
  await page.getByRole('button', { name: 'Switch to Manual' }).click({ timeout: 15000 })
  expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([CLEAR, ORANGE])

  await page.getByRole('button', { name: 'Erase brush (B)' }).click()
  const box = (await page.locator('#preview').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([CLEAR, CLEAR])
  await undo(page).click()
  expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([CLEAR, ORANGE])
})

for (const order of ['cancel first', 'switch first'] as const) {
  test(`cancelled AI leaves the initial manual mask (${order})`, async ({ page }) => {
    await page.route('**/assets/models/u2netp-v1.onnx', () => {})
    await open(page)
    await choose(page, subject())
    await page.getByRole('button', { name: 'Remove background' }).click()
    const cancel = page.getByRole('button', { name: 'Cancel' })
    await expect(cancel).toBeVisible()
    if (order === 'switch first') {
      await manual(page)
      expect(await posts(page)).toBe(0)
      await cancel.click()
    } else {
      await cancel.click()
      await manual(page)
    }
    expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([CLEAR, ORANGE])
    expect(await posts(page)).toBe(1)
  })
}

test('a download requested in the same task waits for the initial mask', async ({ page }) => {
  await open(page)
  await choose(page, subject())
  await hold(page)
  const file = save(page, () =>
    page.evaluate(() => {
      const tab = [...document.querySelectorAll<HTMLElement>('[role=tab]')].find((el) => el.textContent?.trim() === 'Manual')!
      tab.click()
      document.querySelector<HTMLFormElement>('form.controls')!.requestSubmit()
    }),
  )
  await waitHeld(page)
  await expect(downloadButton(page)).toBeDisabled()
  await expect(page.locator('#status')).toHaveText('Updating mask…')
  await release(page)
  expect((await pixels(page, await file, [[0, 0], [400, 300]])).at).toEqual([CLEAR, ORANGE])
})

test('rapid switching and setting changes while pending end on the current settings', async ({ page }) => {
  await open(page)
  await choose(page, subject('#eeeeee'))
  await hold(page)
  await manual(page)
  await waitHeld(page)
  for (let i = 0; i < 4; i++) {
    await auto(page)
    await manual(page)
  }
  expect(await posts(page)).toBe(1)
  await page.getByRole('slider', { name: 'Tolerance' }).fill('20')
  await page.getByRole('slider', { name: 'Tolerance' }).fill('0')
  await release(page)
  expect((await exported(page, [[0, 0]])).at).toEqual([[238, 238, 238, 255]])
  // One pending request plus one for the final settings.
  expect(await posts(page)).toBe(2)
  await auto(page)
  await manual(page)
  await expect(downloadButton(page)).toBeEnabled()
  expect(await posts(page)).toBe(2)
})

test('replacing the image while a mask is pending masks only the new image', async ({ page }) => {
  await open(page)
  await choose(page, subject())
  await hold(page)
  await manual(page)
  await waitHeld(page)
  await release(page)
  await expect(downloadButton(page)).toBeEnabled()

  await hold(page)
  await page.getByRole('slider', { name: 'Tolerance' }).fill('13')
  await waitHeld(page)
  const next: Scene = { width: 640, height: 480, background: '#ffffff', blocks: [['#ff6600', 0, 0, 100, 100]] }
  await choose(page, next, 'next')
  await release(page)
  const out = await exported(page, [[50, 50], [300, 200], [639, 479]])
  expect(out).toMatchObject({ width: 640, height: 480 })
  expect(out.at).toEqual([ORANGE, CLEAR, CLEAR])
  await expect(undo(page)).toBeDisabled()
})

test('Start over while a mask is pending discards it and the next image works', async ({ page }) => {
  await open(page)
  await choose(page, subject())
  await hold(page)
  await manual(page)
  await waitHeld(page)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
  await release(page)

  const next: Scene = { width: 640, height: 480, background: '#ffffff', blocks: [['#ff6600', 0, 0, 100, 100]] }
  await choose(page, next, 'next')
  expect((await exported(page, [[300, 200]])).at).toEqual([WHITE])
  await manual(page)
  expect((await exported(page, [[50, 50], [300, 200]])).at).toEqual([ORANGE, CLEAR])
})

test('leaving the page while a mask is pending raises no error', async ({ page }) => {
  await open(page)
  await choose(page, subject())
  await hold(page)
  await manual(page)
  await waitHeld(page)
  await page.locator('header a[href="/"]').first().click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('#preview')).toHaveCount(0)
  await release(page)
})

test('selected area waits for a click, and Reset edits returns to the untouched image', async ({ page }) => {
  await open(page)
  await choose(page, subject('#ffffff', [['#ffffff', 350, 250, 100, 100]]))
  await manual(page)
  await expect(downloadButton(page)).toBeEnabled()
  await page.getByLabel('Removal method').selectOption('seed')
  await expect(page.getByText('Click any region on the image')).toBeVisible()
  await page.getByRole('button', { name: 'Reset edits' }).click()
  await auto(page)
  await manual(page)
  expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([WHITE, WHITE])
  expect(await posts(page)).toBe(1)

  const colourPicker = page.getByRole('button', { name: 'Colour picker (I)' })
  await colourPicker.click()
  const box = (await page.locator('#preview').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  expect((await exported(page, [[0, 0], [400, 300], [250, 200]])).at).toEqual([WHITE, CLEAR, ORANGE])

  // A new image in this mode is left alone until a region is chosen.
  const before = await posts(page)
  await choose(page, { width: 640, height: 480, background: '#ffffff', blocks: [['#ff6600', 0, 0, 100, 100]] }, 'next')
  expect((await exported(page, [[300, 200]])).at).toEqual([WHITE])
  expect(await posts(page)).toBe(before)
})

test('entering Manual keeps view and background settings, and manual reset recalculates', async ({ page }) => {
  await open(page)
  await choose(page, subject())
  await page.getByRole('slider', { name: 'Brush size' }).fill('40')
  await page.getByRole('button', { name: 'Solid' }).click()
  await page.getByLabel('Background colour HEX').fill('#0000ff')
  await page.getByRole('button', { name: 'Zoom in (+)' }).click()
  const zoom = await page.getByRole('button', { name: 'Zoom to 100%' }).textContent()
  await manual(page)
  expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([[0, 0, 255, 255], ORANGE])
  await expect(page.getByRole('button', { name: 'Zoom to 100%' })).toHaveText(zoom!)
  await expect(page.getByRole('slider', { name: 'Brush size' })).toHaveValue('40')

  await page.getByLabel('Remove colour HEX').fill('#00ff00')
  expect((await exported(page, [[0, 0]])).at).toEqual([WHITE])
  await page.getByRole('button', { name: 'Reset manual settings' }).click()
  await expect(page.getByLabel('Remove colour HEX')).toHaveValue('#ffffff')
  expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([[0, 0, 255, 255], ORANGE])
})

test('an image at the size limits is masked once and the page stays responsive', async ({ page }) => {
  test.setTimeout(90000)
  await open(page)
  await choose(page, { width: 4096, height: 1953, background: '#ffffff', blocks: [['#ff6600', 1000, 500, 2000, 900]] })
  await page.evaluate(() => {
    const gaps = { last: performance.now(), worst: 0 }
    Object.assign(window, { gaps })
    setInterval(() => {
      const now = performance.now()
      gaps.worst = Math.max(gaps.worst, now - gaps.last)
      gaps.last = now
    }, 10)
  })
  await manual(page)
  await expect(downloadButton(page)).toBeEnabled({ timeout: 30000 })
  for (let i = 0; i < 6; i++) {
    await auto(page)
    await manual(page)
  }
  const worst = await page.evaluate(() => (window as unknown as { gaps: { worst: number } }).gaps.worst)
  test.info().annotations.push({ type: 'longest main-thread gap', description: `${Math.round(worst)} ms` })
  console.log(`longest main-thread gap at 8 MP: ${Math.round(worst)} ms`)
  expect(worst).toBeLessThan(2000)
  expect(await posts(page)).toBe(1)
  const out = await exported(page, [[0, 0], [4095, 1952], [2000, 900]])
  expect(out).toMatchObject({ width: 4096, height: 1953 })
  expect(out.at).toEqual([CLEAR, CLEAR, ORANGE])
})

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('the initial mask is applied at phone width', async ({ page }) => {
    await open(page)
    await choose(page, subject())
    await page.getByRole('tab', { name: 'Manual' }).tap()
    expect((await exported(page, [[0, 0], [400, 300]])).at).toEqual([CLEAR, ORANGE])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})
