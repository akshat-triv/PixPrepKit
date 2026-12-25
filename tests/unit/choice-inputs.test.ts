import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from '@vue/compiler-sfc'
import { expect, test } from 'vitest'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

function source(path: string) {
  return readFileSync(resolve(root, path), 'utf8')
}

function descriptor(path: string) {
  const { descriptor, errors } = parse(source(path), { filename: path })
  expect(errors).toEqual([])
  return descriptor
}

test('CheckInput is a labeled checkbox with a visually hidden native input', () => {
  const sfc = descriptor('app/components/CheckInput.vue')
  const template = sfc.template?.content || ''
  expect(sfc.scriptSetup?.content).toContain('defineModel<boolean>')
  expect(template).toMatch(/<label[^>]*class="[^"]*\bcheck\b[^"]*"/)
  expect(template).toContain('type="checkbox"')
  expect(template).toContain('class="choice-native"')
  expect(template).toContain('v-model="checked"')
  expect(template).toContain('<slot')
  expect(template).not.toContain('type="radio"')
})

test('RadioInput is a labeled radio with a visually hidden native input', () => {
  const sfc = descriptor('app/components/RadioInput.vue')
  const template = sfc.template?.content || ''
  expect(sfc.scriptSetup?.content).toContain('defineModel')
  expect(template).toMatch(/<label[^>]*class="[^"]*\bcheck\b[^"]*"/)
  expect(template).toContain('type="radio"')
  expect(template).toContain('class="choice-native"')
  expect(template).toContain(':name="name"')
  expect(template).toContain(':value="value"')
  expect(template).toContain('v-model="selected"')
  expect(template).toContain('<slot')
  expect(template).not.toContain('type="checkbox"')
})

test('editors use the custom checkbox and radio components', () => {
  const editors = [
    'app/components/CompressEditor.vue',
    'app/components/ResizeEditor.vue',
    'app/components/ConvertEditor.vue',
    'app/components/CombineEditor.vue',
    'app/components/BackgroundEditor.vue',
    'app/components/WatermarkEditor.vue',
  ]
  for (const path of editors) {
    const vue = source(path)
    expect(vue).not.toMatch(/type=["']checkbox["']/)
    expect(vue).not.toMatch(/type=["']radio["']/)
  }
  expect(source('app/components/CompressEditor.vue')).toContain('<RadioInput')
  expect(source('app/components/CompressEditor.vue')).toContain('<CheckInput')
  expect(source('app/components/ResizeEditor.vue')).toContain('<RadioInput')
  expect(source('app/components/ResizeEditor.vue')).toContain('<CheckInput')
})

test('range inputs follow the theme and use the button color', () => {
  const css = source('app/assets/main.scss')
  expect(css).toMatch(/--btn:\s*#191919/)
  expect(css).toMatch(/:root\[data-theme='dark'\][^{]*\{[^}]*--btn:\s*#f6f6f4/s)
  expect(css).toMatch(/\.controls input\[type='range'\]\s*\{[^}]*accent-color:\s*var\(--btn\)/s)
  expect(css).toContain('--range-progress')
  expect(css).toContain('::-webkit-slider-thumb')
  expect(css).toContain('::-moz-range-thumb')
  expect(css).toContain('::-moz-range-progress')
  expect(css).toMatch(/::-webkit-slider-runnable-track\s*\{[^}]*var\(--btn\)\s+0\s+var\(--range-progress\)/s)
  expect(css).toMatch(/::-webkit-slider-thumb\s*\{[^}]*background:\s*var\(--btn\)/s)
  expect(css).toMatch(/::-webkit-slider-runnable-track\s*\{[^}]*height:\s*8px[^}]*border:\s*0/s)
  expect(css).toMatch(/::-moz-range-track\s*\{[^}]*height:\s*8px[^}]*border:\s*0/s)
  expect(css).toMatch(/::-moz-range-progress\s*\{[^}]*height:\s*8px[^}]*border:\s*0/s)
  expect(css).toMatch(/::-moz-range-progress\s*\{[^}]*background:\s*var\(--btn\)/s)
  expect(css).toMatch(/::-moz-range-thumb\s*\{[^}]*background:\s*var\(--btn\)/s)
  expect(source('app/components/EditorChrome.vue')).toContain('--range-progress')
})

test('choice controls follow the theme and use the button color when checked', () => {
  const css = source('app/assets/main.scss')
  expect(css).toContain('.choice-native')
  expect(css).toMatch(/\.choice-native\s*\{[^}]*opacity:\s*0/s)
  expect(css).toContain('background: var(--card)')
  expect(css).toContain('border: 1.5px solid var(--border)')
  expect(css).toMatch(/--btn-text:\s*#f6f6f4/)
  expect(css).toMatch(/:root\[data-theme='dark'\][^{]*\{[^}]*--btn-text:\s*#191919/s)
  expect(css).toMatch(/\.choice-native:checked \+ \.choice-mark\s*\{[^}]*var\(--btn\)/s)
  expect(css).toMatch(/\.choice-native:checked \+ \.choice-mark::after\s*\{[^}]*border:\s*solid var\(--btn-text\)/s)
  expect(css).toMatch(/\.choice-round \.choice-native:checked \+ \.choice-mark\s*\{[^}]*transparent/s)
  expect(css).toMatch(/\.choice-round \.choice-native:checked \+ \.choice-mark\s*\{[^}]*var\(--btn\)/s)
  expect(css).toContain(':root[data-theme=\'dark\']')
})
