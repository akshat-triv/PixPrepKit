import { readFile } from 'node:fs/promises'
import { blurRgba } from '../../app/lib/background-blur'
import { test as base, expect, type Page } from './ready'

type Block = [string, number, number, number, number]
interface Scene {
  width: number
  height: number
  /** Two checkerboard colours, or null to leave the canvas transparent. */
  checks: [string, string] | null
  cell?: number
  blocks: Block[]
  type?: 'image/png' | 'image/webp' | 'image/jpeg'
}
interface Picture {
  width: number
  height: number
  data: Uint8ClampedArray
}
interface BlurProbe {
  posts: number
  hold: boolean
  held: (() => void)[]
  live: number
  canvases: HTMLCanvasElement[]
  lastBlob?: Blob
}
declare global {
  interface Window {
    blurProbe: BlurProbe
  }
}

const ORANGE = [255, 102, 0, 255]
const CHECKS: [string, string] = ['#ffffff', '#80b0ff']

/** Counts blur requests, live blur workers and canvases, and can keep requests pending. */
function installProbe() {
  const probe: BlurProbe = { posts: 0, hold: false, held: [], live: 0, canvases: [] }
  window.blurProbe = probe

  const blurWorkers = new Set<Worker>()
  const NativeWorker = window.Worker
  window.Worker = class extends NativeWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      if (!String(url).includes('blur.worker')) return
      blurWorkers.add(this)
      probe.live = blurWorkers.size
    }
    override terminate() {
      super.terminate()
      blurWorkers.delete(this)
      probe.live = blurWorkers.size
    }
  }
  const post = NativeWorker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void
  NativeWorker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const data = args[0]
    if (!data || typeof data !== 'object' || !('sigma' in data)) return post.apply(this, args)
    probe.posts++
    if (probe.hold) probe.held.push(() => post.apply(this, args))
    else post.apply(this, args)
  } as typeof NativeWorker.prototype.postMessage

  const create = document.createElement.bind(document)
  document.createElement = ((name: string, options?: ElementCreationOptions) => {
    const element = create(name, options)
    if (element instanceof HTMLCanvasElement) probe.canvases.push(element)
    return element
  }) as typeof document.createElement

  const objectUrl = URL.createObjectURL.bind(URL)
  URL.createObjectURL = (value) => {
    if (value instanceof Blob) probe.lastBlob = value
    return objectUrl(value)
  }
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

function subject(extra: Partial<Scene> = {}): Scene {
  return { width: 800, height: 600, checks: CHECKS, blocks: [['#ff6600', 200, 150, 400, 300]], ...extra }
}

async function draw(page: Page, scene: Scene) {
  const made = await page.evaluate(async (s) => {
    const canvas = document.createElement('canvas')
    canvas.width = s.width
    canvas.height = s.height
    const ctx = canvas.getContext('2d')!
    if (s.checks) {
      const cell = s.cell ?? 8
      ctx.fillStyle = s.checks[0]
      ctx.fillRect(0, 0, s.width, s.height)
      ctx.fillStyle = s.checks[1]
      for (let y = 0; y < s.height; y += cell)
        for (let x = (y / cell) % 2 ? cell : 0; x < s.width; x += cell * 2) ctx.fillRect(x, y, cell, cell)
    }
    for (const [colour, x, y, w, h] of s.blocks) {
      ctx.fillStyle = colour
      ctx.fillRect(x, y, w, h)
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), s.type ?? 'image/png', 1),
    )
    canvas.width = 0
    const url = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.readAsDataURL(blob)
    })
    return { type: blob.type, url }
  }, scene)
  return { type: made.type, buffer: Buffer.from(made.url.split(',')[1]!, 'base64') }
}

async function choose(page: Page, scene: Scene, name = 'subject') {
  const { type, buffer } = await draw(page, scene)
  await page.locator('input[type=file]').first().setInputFiles({ name: `${name}.${type.split('/')[1]}`, mimeType: type, buffer })
  await expect(page.getByText(`${scene.width} × ${scene.height} px`).first()).toBeVisible()
  await expect(downloadButton(page)).toBeEnabled()
  return { type, buffer }
}

/** Decoded RGBA of an exported file, or of the preview canvas when no file is given. */
async function decode(page: Page, buffer?: Buffer): Promise<Picture> {
  const out = await page.evaluate(async (data) => {
    let canvas = document.querySelector<HTMLCanvasElement>('#preview')!
    if (data) {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes]))
      canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
      bitmap.close()
    }
    const { width, height } = canvas
    const rgba = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
    if (data) canvas.width = 0
    const url = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.readAsDataURL(new Blob([rgba]))
    })
    return { width, height, url }
  }, buffer?.toString('base64'))
  return { width: out.width, height: out.height, data: new Uint8ClampedArray(Buffer.from(out.url.split(',')[1]!, 'base64')) }
}

const open = (page: Page) => page.goto('/remove-background/')
const downloadButton = (page: Page) => page.getByRole('button', { name: 'Download', exact: true })
const mode = (page: Page, name: 'Transparent' | 'Solid' | 'Image' | 'Blur') =>
  page.locator('button.bg-opt', { hasText: name }).click()
const intensity = (page: Page, value: number) => page.getByRole('slider', { name: 'Blur intensity' }).fill(String(value))
const posts = (page: Page) => page.evaluate(() => window.blurProbe.posts)
const hold = (page: Page) => page.evaluate(() => {
  window.blurProbe.hold = true
})
const waitHeld = (page: Page) => page.waitForFunction(() => window.blurProbe.held.length > 0)
const release = (page: Page) => page.evaluate(() => {
  window.blurProbe.hold = false
  for (const send of window.blurProbe.held.splice(0)) send()
})

/** Remove both checkerboard colours, connected to the edges. */
async function manual(page: Page) {
  await page.getByRole('tab', { name: 'Manual' }).click()
  await page.getByRole('slider', { name: 'Tolerance' }).fill('40')
  await expect(downloadButton(page)).toBeEnabled()
}

async function save(page: Page, action = () => downloadButton(page).click()) {
  const pending = page.waitForEvent('download')
  await action()
  return readFile(await (await pending).path())
}
const exported = async (page: Page) => decode(page, await save(page))

/** Playwright's Firefox emits no download event for WebP, so read the blob handed to the download link. */
async function exportedWebp(page: Page, browserName: string) {
  if (browserName !== 'firefox') return save(page)
  await page.evaluate(() => {
    window.blurProbe.lastBlob = undefined
  })
  await downloadButton(page).click()
  await page.waitForFunction(() => window.blurProbe.lastBlob?.type === 'image/webp')
  const bytes = await page.evaluate(async () => [...new Uint8Array(await window.blurProbe.lastBlob!.arrayBuffer())])
  return Buffer.from(bytes)
}

const at = ({ width, data }: Picture, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)]

function lowestAlpha({ data }: Picture) {
  let lowest = 255
  for (let i = 3; i < data.length; i += 4) lowest = Math.min(lowest, data[i]!)
  return lowest
}

/** Mean horizontal change in red across a region: a measure of visible detail. */
function detail({ width, data }: Picture, x0 = 8, y0 = 8, w = 120, h = 120) {
  let total = 0
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) total += Math.abs(data[(y * width + x) * 4]! - data[(y * width + x + 1) * 4]!)
  return total / (w * h)
}

/** Largest and mean premultiplied channel difference. */
function difference(a: Picture, b: Picture) {
  expect([a.width, a.height]).toEqual([b.width, b.height])
  let max = 0
  let total = 0
  for (let i = 0; i < a.data.length; i++) {
    const alpha = i | 3
    const d =
      i === alpha
        ? Math.abs(a.data[i]! - b.data[i]!)
        : Math.abs(a.data[i]! * a.data[alpha]! - b.data[i]! * b.data[alpha]!) / 255
    if (d > max) max = d
    total += d
  }
  return { max, mean: total / a.data.length }
}

/** What the export should be: the untouched source through its mask, over the mask-weighted blurred source. */
function compose(source: Picture, alpha: Picture, sigma: number): Picture {
  const mask = new Uint8ClampedArray(source.width * source.height)
  for (let i = 0; i < mask.length; i++) mask[i] = alpha.data[i * 4 + 3]!
  const back = blurRgba(source.data.slice(), source.width, source.height, sigma, mask)
  const data = new Uint8ClampedArray(back.length)
  for (let i = 0; i < data.length; i += 4) {
    const fa = alpha.data[i + 3]! / 255
    const ba = (back[i + 3]! / 255) * (1 - fa)
    const out = fa + ba
    for (let c = 0; c < 3; c++) data[i + c] = out ? (source.data[i + c]! * fa + back[i + c]! * ba) / out : 0
    data[i + 3] = out * 255
  }
  return { ...source, data }
}

async function expectComposed(page: Page, source: Picture, sigma: number) {
  await mode(page, 'Transparent')
  const alpha = await exported(page)
  await mode(page, 'Blur')
  await intensity(page, sigma)
  const result = await exported(page)
  expect(difference(result, compose(source, alpha, sigma)).max).toBeLessThanOrEqual(3)
  return result
}

for (const type of ['png', 'webp'] as const) {
  test(`an opaque image stays fully opaque after blur (${type})`, async ({ page, browserName }) => {
    test.skip(type === 'webp' && browserName === 'webkit', 'WebKit cannot encode WebP.')
    await open(page)
    await choose(page, subject())
    await manual(page)
    await mode(page, 'Blur')
    await page.getByLabel('Save as').selectOption(type)
    const file = type === 'webp' ? await exportedWebp(page, browserName) : await save(page)
    const out = await decode(page, file)
    const alphas = [[0, 0], [5, 5], [10, 10], [20, 20], [50, 50]].map(([x, y]) => at(out, x!, y!)[3])
    console.log(`${browserName} ${type} alpha at 0, 5, 10, 20, 50: ${alphas.join(', ')}`)
    expect([out.width, out.height]).toEqual([800, 600])
    expect(alphas).toEqual([255, 255, 255, 255, 255])
    for (const [x, y] of [[0, 0], [799, 0], [0, 599], [799, 599], [400, 0], [400, 599], [0, 300], [799, 300]])
      expect(at(out, x!, y!)[3]).toBe(255)
    expect(lowestAlpha(out)).toBe(255)
  })
}

test('blur softens the background and keeps the subject identical', async ({ page, browserName }) => {
  await open(page)
  const { buffer } = await choose(page, subject())
  const source = await decode(page, buffer)
  await manual(page)
  await mode(page, 'Blur')
  const out = await exported(page)
  console.log(`${browserName} background detail: ${detail(source).toFixed(2)} before, ${detail(out).toFixed(2)} after`)
  expect(detail(source)).toBeGreaterThan(10)
  expect(detail(out)).toBeLessThan(1)
  for (let y = 150; y < 450; y++) for (let x = 200; x < 600; x++) if (at(out, x, y).join() !== ORANGE.join()) throw new Error(`Subject changed at ${x}, ${y}`)
})

test('blur does not depend on the native canvas filter', async ({ page }) => {
  await open(page)
  await choose(page, subject())
  await manual(page)
  await mode(page, 'Blur')
  const normal = await exported(page)

  await page.addInitScript(() => {
    delete (CanvasRenderingContext2D.prototype as unknown as { filter?: string }).filter
  })
  await page.reload()
  expect(await page.evaluate(() => 'filter' in CanvasRenderingContext2D.prototype)).toBe(false)
  await choose(page, subject())
  await manual(page)
  await mode(page, 'Blur')
  const without = await exported(page)
  expect(detail(without)).toBeLessThan(1)
  expect(lowestAlpha(without)).toBe(255)
  expect(difference(normal, without).max).toBe(0)
})

test('intensity changes the strength without accumulating', async ({ page }) => {
  await open(page)
  // Large cells keep detail measurable at the highest intensity.
  const { buffer } = await choose(page, subject({ cell: 40 }))
  const source = await decode(page, buffer)
  await manual(page)
  await mode(page, 'Blur')
  const results: Picture[] = []
  for (const value of [2, 12, 30, 2]) {
    await intensity(page, value)
    results.push(await exported(page))
  }
  const levels = [source, ...results.slice(0, 3)].map((picture) => detail(picture))
  for (let i = 1; i < levels.length; i++) expect(levels[i]!).toBeLessThan(levels[i - 1]!)
  expect(difference(results[0]!, results[3]!).max).toBe(0)
  for (const picture of results) expect(lowestAlpha(picture)).toBe(255)
})

test('a feathered mask blends the sharp subject over the blurred original', async ({ page }) => {
  await open(page)
  const { buffer } = await choose(page, subject())
  const source = await decode(page, buffer)
  await manual(page)
  await page.getByText('Refine edges', { exact: true }).click()
  await page.getByRole('slider', { name: 'Feather' }).fill('8')
  for (const value of [2, 12, 30]) {
    const out = await expectComposed(page, source, value)
    expect(lowestAlpha(out)).toBe(255)
    expect(at(out, 400, 300)).toEqual(ORANGE)
  }
})

for (const [name, scene] of Object.entries<Scene>({
  'portrait, subject on the edge': subject({ width: 300, height: 700, blocks: [['#ff6600', 0, 200, 180, 500]] }),
  'subject filling most of the frame': subject({ blocks: [['#ff6600', 12, 12, 776, 576]] }),
  'solid background': subject({ checks: ['#ffffff', '#ffffff'] }),
  'smaller than the blur kernel': { width: 9, height: 5, checks: CHECKS, cell: 1, blocks: [['#ff6600', 3, 1, 3, 3]] },
  'JPG source': subject({ type: 'image/jpeg' }),
})) {
  test(`blur composites correctly: ${name}`, async ({ page }) => {
    await open(page)
    const { buffer } = await choose(page, scene)
    const source = await decode(page, buffer)
    await manual(page)
    const out = await expectComposed(page, source, 30)
    expect([out.width, out.height]).toEqual([scene.width, scene.height])
    expect(lowestAlpha(out)).toBe(255)
  })
}

for (const type of ['image/png', 'image/webp'] as const) {
  test(`existing transparency is blended, not overwritten (${type})`, async ({ page }) => {
    await open(page)
    const { type: made, buffer } = await choose(page, {
      width: 600,
      height: 400,
      checks: null,
      blocks: [['#ff6600', 300, 0, 300, 400], ['rgba(0, 0, 255, 0.5)', 150, 100, 100, 200]],
      type,
    })
    test.skip(made !== type, 'This browser cannot encode WebP.')
    const source = await decode(page, buffer)
    await manual(page)
    const out = await expectComposed(page, source, 6)
    expect(at(out, 5, 5)[3]).toBe(0)
    expect(at(out, 599, 200)).toEqual(ORANGE)
    const semi = at(out, 200, 200)[3]!
    expect(semi).toBeGreaterThan(128)
    expect(semi).toBeLessThan(255)
  })
}

test('blur does not bleed subject colour into the background', async ({ page }) => {
  await open(page)
  const sky = [187, 228, 252, 255]
  await choose(page, subject({ checks: ['#bbe4fc', '#bbe4fc'] }))
  await page.getByRole('tab', { name: 'Manual' }).click()
  await page.getByLabel('Remove colour HEX').fill('#bbe4fc')
  await expect(downloadButton(page)).toBeEnabled()
  await mode(page, 'Blur')
  for (const value of [12, 30]) {
    await intensity(page, value)
    const out = await exported(page)
    expect(lowestAlpha(out)).toBe(255)
    // Pixels 1–20 px outside the orange subject stay pure sky with no orange glow.
    for (const [x, y] of [[199, 300], [190, 300], [600, 300], [610, 300], [400, 149], [400, 450]]) {
      const actual = at(out, x!, y!)
      for (let c = 0; c < 4; c++) expect(Math.abs(actual[c]! - sky[c]!)).toBeLessThanOrEqual(2)
    }
    expect(at(out, 400, 300)).toEqual(ORANGE)
  }
})

test('switching modes keeps the mask and brush edits, and mode switches reuse the blur', async ({ page }) => {
  await open(page)
  await choose(page, subject())
  await manual(page)
  await mode(page, 'Blur')
  await expect.poll(async () => detail(await decode(page))).toBeLessThan(1)
  const beforeBrush = await posts(page)

  await page.getByRole('button', { name: 'Erase brush (B)' }).click()
  const box = (await page.locator('#preview').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect.poll(async () => posts(page)).toBeGreaterThan(beforeBrush)
  const blur = await exported(page)
  expect(lowestAlpha(blur)).toBe(255)
  const afterBrush = await posts(page)
  await mode(page, 'Transparent')
  const clear = await exported(page)
  expect(at(clear, 400, 300)[3]).toBe(0)
  expect(at(clear, 210, 160)).toEqual(ORANGE)

  const { buffer } = await draw(page, { width: 50, height: 50, checks: null, blocks: [['#00ff00', 0, 0, 50, 50]] })
  for (let round = 0; round < 3; round++) {
    await mode(page, 'Solid')
    expect(at(await exported(page), 0, 0)).toEqual([255, 255, 255, 255])
    await mode(page, 'Image')
    if (!round) await page.locator('.bg-subpanel input[type=file]').setInputFiles({ name: 'green.png', mimeType: 'image/png', buffer })
    await expect.poll(async () => at(await decode(page), 0, 0)).toEqual([0, 255, 0, 255])
    expect(at(await exported(page), 0, 0)).toEqual([0, 255, 0, 255])
    await mode(page, 'Blur')
    expect(difference(await exported(page), blur).max).toBe(0)
    await mode(page, 'Transparent')
    expect(difference(await exported(page), clear).max).toBe(0)
  }
  // Mode switches without mask changes reuse the cached blur.
  expect(await posts(page)).toBe(afterBrush)
  await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click()
  expect(at(await exported(page), 400, 300)).toEqual(ORANGE)
})

test('an AI mask is preserved under blur', async ({ page }) => {
  test.setTimeout(90000)
  await open(page)
  const { buffer } = await choose(page, subject())
  const source = await decode(page, buffer)
  await page.getByRole('button', { name: 'Remove background' }).click()
  await expect(page.getByRole('button', { name: 'Undo (Ctrl+Z)' })).toBeEnabled({ timeout: 60000 })
  expect(lowestAlpha(await expectComposed(page, source, 12))).toBe(255)
})

test('the scaled preview matches the full-size export', async ({ page }) => {
  await open(page)
  await choose(page, subject({ width: 2800, height: 1800, cell: 50, blocks: [['#ff6600', 800, 500, 1200, 800]] }))
  await manual(page)
  await mode(page, 'Blur')
  for (const value of [2, 12, 30]) {
    await intensity(page, value)
    const file = await save(page)
    // Scale the export to the preview's size the way the browser would display it.
    const scaled = async () => {
      const preview = await decode(page)
      const small = await page.evaluate(async ({ data, width, height }) => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(bitmap, 0, 0, width, height)
        return canvas.toDataURL('image/png').split(',')[1]!
      }, { data: file.toString('base64'), width: preview.width, height: preview.height })
      return difference(preview, await decode(page, Buffer.from(small, 'base64')))
    }
    await expect.poll(async () => (await scaled()).mean, { timeout: 15000 }).toBeLessThan(1)
    const preview = await decode(page)
    expect([preview.width, preview.height]).toEqual([1400, 900])
    expect(lowestAlpha(preview)).toBe(255)
  }
})

test('PNG and JPG exports look the same', async ({ page }) => {
  await open(page)
  await choose(page, subject())
  await manual(page)
  await mode(page, 'Blur')
  const png = await exported(page)
  await page.getByLabel('Save as').selectOption('jpeg')
  await page.getByRole('slider', { name: 'Export quality' }).fill('100')
  const jpg = await exported(page)
  expect(lowestAlpha(jpg)).toBe(255)
  expect(difference(png, jpg).mean).toBeLessThan(2)
})

test('rapid changes run at most one request behind and end on the last value', async ({ page }) => {
  await open(page)
  const { buffer } = await choose(page, subject())
  const source = await decode(page, buffer)
  await manual(page)
  await mode(page, 'Transparent')
  const alpha = await exported(page)
  await hold(page)
  await mode(page, 'Blur')
  await waitHeld(page)
  // No unblurred background is shown while the first blur is pending.
  expect(at(await decode(page), 2, 2)[3]).toBe(0)
  for (let value = 3; value <= 30; value++) await intensity(page, value)
  await intensity(page, 20)
  expect(await posts(page)).toBe(1)
  await release(page)
  const expected = compose(source, alpha, 20)
  await expect.poll(async () => difference(await decode(page), expected).max).toBeLessThanOrEqual(3)
  expect(await posts(page)).toBe(2)
})

test('a download requested with a new intensity uses it, even if settings change afterwards', async ({ page }) => {
  await open(page)
  const { buffer } = await choose(page, subject())
  const source = await decode(page, buffer)
  await manual(page)
  await mode(page, 'Transparent')
  const alpha = await exported(page)
  await mode(page, 'Blur')
  await hold(page)
  const file = save(page, () =>
    page.evaluate(() => {
      const slider = document.querySelector<HTMLInputElement>('input[aria-label="Blur intensity"]')!
      slider.value = '25'
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      document.querySelector<HTMLFormElement>('form.controls')!.requestSubmit()
    }),
  )
  await page.waitForFunction(() => window.blurProbe.held.length === 2)
  await mode(page, 'Solid')
  await release(page)
  expect(difference(await decode(page, await file), compose(source, alpha, 25)).max).toBeLessThanOrEqual(3)
})

for (const action of ['Start over', 'replacement image'] as const) {
  test(`${action} during an export blur discards it`, async ({ page }) => {
    const downloads: string[] = []
    page.on('download', (download) => downloads.push(download.suggestedFilename()))
    await open(page)
    await choose(page, subject())
    await manual(page)
    await mode(page, 'Blur')
    await hold(page)
    await intensity(page, 25)
    await downloadButton(page).click()
    await page.waitForFunction(() => window.blurProbe.held.length === 2)

    const next = subject({ width: 640, height: 480, blocks: [['#ff6600', 0, 0, 100, 100]] })
    if (action === 'Start over') {
      await page.getByRole('button', { name: 'Start over' }).click()
      await expect(page.locator('#preview')).toHaveCount(0)
      expect(await page.evaluate(() => window.blurProbe.live)).toBe(0)
      await release(page)
      await choose(page, next, 'next')
      await manual(page)
      await mode(page, 'Blur')
    } else {
      await release(page)
      await hold(page)
      await intensity(page, 26)
      await choose(page, next, 'next')
      await release(page)
    }
    const already = downloads.length
    const out = await exported(page)
    expect([out.width, out.height]).toEqual([640, 480])
    expect(at(out, 50, 50)).toEqual(ORANGE)
    expect(detail(out, 300, 200)).toBeLessThan(1)
    expect(lowestAlpha(out)).toBe(255)
    if (action === 'Start over') expect(already).toBe(0)
    expect(downloads.at(-1)).toContain('next')
  })
}

test('leaving the page during a blur stops the worker', async ({ page }) => {
  await open(page)
  await choose(page, subject())
  await hold(page)
  await mode(page, 'Blur')
  await waitHeld(page)
  await page.locator('header a[href="/"]').first().click()
  await expect(page.locator('#preview')).toHaveCount(0)
  expect(await page.evaluate(() => window.blurProbe.live)).toBe(0)
  await release(page)
})

test('a failed blur saves nothing, explains why and keeps the session', async ({ page }) => {
  const downloads: string[] = []
  page.on('download', (download) => downloads.push(download.suggestedFilename()))
  await page.route('**/blur.worker*', (route) => route.abort('failed'))
  await open(page)
  await choose(page, subject())
  await manual(page)
  await mode(page, 'Blur')
  await expect(page.locator('#notice')).toContainText('blur could not be previewed')
  await downloadButton(page).click()
  await expect(page.locator('#status')).toContainText('nothing was downloaded')
  expect(downloads).toEqual([])
  // The preview shows the cut-out, not an unblurred background.
  expect(at(await decode(page), 2, 2)[3]).toBe(0)
  await expect(page.getByRole('slider', { name: 'Tolerance' })).toHaveValue('40')

  await page.unroute('**/blur.worker*')
  const out = await exported(page)
  expect(detail(out)).toBeLessThan(1)
  expect(lowestAlpha(out)).toBe(255)
  expect(at(out, 400, 300)).toEqual(ORANGE)
})

test('8 MP exports stay responsive and release their resources', async ({ page, browserName }) => {
  test.setTimeout(180000)
  await open(page)
  await choose(page, subject({ width: 4096, height: 1953, cell: 64, blocks: [['#ff6600', 1000, 500, 2000, 900]] }))
  await manual(page)
  await mode(page, 'Blur')
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : undefined
  const usage = async () => {
    const pixels = await page.evaluate(() => window.blurProbe.canvases.reduce((sum, c) => sum + c.width * c.height, 0))
    if (!cdp) return { pixels, heap: 0 }
    await cdp.send('HeapProfiler.collectGarbage')
    const heap = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number; backingStorageSize?: number }
    return { pixels, heap: (heap.usedSize + (heap.backingStorageSize ?? 0)) / 1e6 }
  }
  await page.evaluate(() => {
    const gaps = { last: performance.now(), worst: 0 }
    Object.assign(window, { gaps })
    setInterval(() => {
      const now = performance.now()
      gaps.worst = Math.max(gaps.worst, now - gaps.last)
      gaps.last = now
    }, 5)
  })
  const worst = () => page.evaluate(() => {
    const { gaps } = window as unknown as { gaps: { worst: number } }
    const value = gaps.worst
    gaps.worst = 0
    return Math.round(value)
  })

  const times: number[] = []
  const samples: Awaited<ReturnType<typeof usage>>[] = []
  let sliderGap = 0
  for (let round = 0; round < 5; round++) {
    await worst()
    for (let value = 2; value <= 30; value += 4) await intensity(page, value)
    await intensity(page, 12 + round)
    sliderGap = Math.max(sliderGap, await worst())
    await page.waitForTimeout(500)
    const start = Date.now()
    await save(page)
    times.push(Date.now() - start)
    samples.push(await usage())
  }
  const exportGap = await worst()
  console.log(
    `${browserName} 8 MP: export ${times.join(', ')} ms; longest main-thread gap ${sliderGap} ms on the slider, ${exportGap} ms on export; ` +
      `canvas MP ${samples.map((s) => (s.pixels / 1e6).toFixed(1)).join(', ')}; heap MB ${samples.map((s) => s.heap.toFixed(0)).join(', ')}`,
  )
  const [first, last] = [samples[1]!, samples.at(-1)!]
  expect(last.pixels).toBeLessThanOrEqual(first.pixels)
  expect(last.heap - first.heap).toBeLessThan(16)
  expect(await page.evaluate(() => window.blurProbe.live)).toBe(1)
  expect(sliderGap).toBeLessThan(1000)

  const out = await exported(page)
  expect([out.width, out.height]).toEqual([4096, 1953])
  expect(lowestAlpha(out)).toBe(255)
  await page.getByRole('button', { name: 'Start over' }).click()
  expect(await page.evaluate(() => window.blurProbe.live)).toBe(0)
})

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('blur works at phone width', async ({ page }) => {
    await open(page)
    await choose(page, subject())
    await manual(page)
    await page.locator('button.bg-opt', { hasText: 'Blur' }).tap()
    const out = await exported(page)
    expect(detail(out)).toBeLessThan(1)
    expect(lowestAlpha(out)).toBe(255)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})
