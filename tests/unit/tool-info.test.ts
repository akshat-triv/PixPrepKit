import { expect, test } from 'vitest'
import { toolInfo } from '../../app/config/tool-info'
import { relatedTools, tools, type ToolSlug } from '../../app/config/tools'

const slugs = tools.map(tool => tool.slug as ToolSlug)

test('each tool has unique landing copy, faqs and valid related tools', () => {
  const headings = new Set<string>()
  const questions = new Set<string>()
  for (const slug of slugs) {
    const copy = toolInfo[slug]
    expect(copy.description.length).toBeGreaterThan(12)
    expect(copy.heading.length).toBeGreaterThan(8)
    expect(copy.cards.length).toBeGreaterThanOrEqual(2)
    expect(copy.cards.length).toBeLessThanOrEqual(3)
    expect(copy.faqs.length).toBeGreaterThanOrEqual(4)
    expect(copy.faqs.length).toBeLessThanOrEqual(6)
    headings.add(copy.heading)
    for (const card of copy.cards) {
      expect(card.icon).toBeTruthy()
      expect(card.title).toBeTruthy()
      expect(card.body.length).toBeGreaterThan(24)
    }
    for (const faq of copy.faqs) {
      expect(faq.q.endsWith('?')).toBe(true)
      expect(faq.a.some(part => part.text.trim())).toBe(true)
      questions.add(faq.q)
      for (const part of faq.a) {
        if (part.href) expect(slugs).toContain(part.href.slice(1) as ToolSlug)
      }
    }
    const related = relatedTools[slug]
    expect(related).toHaveLength(2)
    expect(new Set(related).size).toBe(2)
    expect(related).not.toContain(slug)
    for (const item of related) expect(slugs).toContain(item)
  }
  expect(headings.size).toBe(slugs.length)
  expect(questions.size).toBeGreaterThan(slugs.length * 3)
})
