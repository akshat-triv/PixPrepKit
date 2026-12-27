import { expect, test } from 'vitest'
import { OG_IMAGE, pageKey, pages, publicPath } from '../../app/config/pages'
import { toolInfo } from '../../app/config/tool-info'
import { relatedTools, tools, type ToolSlug } from '../../app/config/tools'

test('public paths keep a trailing slash except for home', () => {
  expect(publicPath('/')).toBe('/')
  expect(publicPath('/compress-image')).toBe('/compress-image/')
  expect(publicPath('/privacy-policy/')).toBe('/privacy-policy/')
  expect(publicPath('/compress-image//')).toBe('/compress-image/')
  expect(publicPath('/resize-image?x=1')).toBe('/resize-image/?x=1')
  expect(publicPath('/privacy-policy#analytics')).toBe('/privacy-policy/#analytics')
  expect(publicPath('/#tools')).toBe('/#tools')
  expect(publicPath('#analytics')).toBe('#analytics')
  expect(publicPath('/assets/OFL.txt')).toBe('/assets/OFL.txt')
  expect(publicPath('/og.png')).toBe('/og.png')
  expect(publicPath('/_nuxt/entry.js')).toBe('/_nuxt/entry.js')
  expect(publicPath('mailto:hello@pixprepkit.com')).toBe('mailto:hello@pixprepkit.com')
  expect(publicPath('https://pixprepkit.com/compress-image')).toBe('https://pixprepkit.com/compress-image')
  expect(pageKey('/compress-image/')).toBe('/compress-image')
  expect(pageKey('/')).toBe('/')
  for (const tool of tools) expect(tool.path).toBe('/' + tool.slug + '/')
})

test('every public page has unique title and description copy', () => {
  const entries = Object.entries(pages)
  expect(entries).toHaveLength(12)
  expect(new Set(entries.map(([, copy]) => copy.title)).size).toBe(12)
  expect(new Set(entries.map(([, copy]) => copy.description)).size).toBe(12)
  for (const [path, copy] of entries) {
    expect(copy.title).toContain('PixPrepKit')
    expect(copy.description.length).toBeGreaterThan(70)
    expect(copy.description.length).toBeLessThan(170)
    expect(copy.description.toLowerCase()).not.toMatch(/100% secure|ai powered|best |lossless|unlimited/)
    if (path !== '/privacy-policy' && path !== '/terms-of-use') {
      expect(copy.description.toLowerCase()).toMatch(/browser|device/)
    }
  }
})

test('background removal copy covers AI and manual modes', () => {
  const copy = pages['/remove-background']!
  expect(copy.title).toBe('Free AI Background Remover Online — PixPrepKit')
  expect(copy.description).toMatch(/automatically with AI or manually by colour/)
  expect(copy.appName).toBe('AI Background Remover — PixPrepKit')
  expect(tools.find(tool => tool.slug === 'remove-background')?.description).toBe('AI background removal.')
  expect(JSON.stringify([pages, tools, toolInfo])).not.toMatch(/remove (a )?solid (image )?background|not subject recognition|does not recogni[sz]e/i)
})

test('social image metadata stays on the local 1200 by 630 card', () => {
  expect(OG_IMAGE.path).toBe('/og.png')
  expect(OG_IMAGE.width).toBe(1200)
  expect(OG_IMAGE.height).toBe(630)
  expect(OG_IMAGE.alt.length).toBeGreaterThan(24)
})

test('related tools follow the documented intent pairs', () => {
  expect(relatedTools['compress-image']).toEqual(['resize-image', 'convert-image'])
  expect(relatedTools['convert-image']).toEqual(['compress-image', 'image-to-pdf'])
  expect(relatedTools['remove-background']).toEqual(['crop-image', 'convert-image'])
  for (const tool of tools) {
    const related = relatedTools[tool.slug as ToolSlug]
    expect(related).toHaveLength(2)
    expect(related).not.toContain(tool.slug)
  }
})
