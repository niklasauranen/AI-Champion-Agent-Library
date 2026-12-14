// Which tab (Agent catalog / Pipelines) a page belongs to (src/lib/librarySection.ts, docs/pipelines.md).
import { describe, it, expect } from 'vitest'
import { LIBRARY_TABS, librarySection } from './librarySection'

describe('librarySection', () => {
  it('the catalog, its agent pages and compare are the catalog tab', () => {
    for (const p of ['/catalog', '/agents/quote-comparison', '/agents/x/skill.zip', '/compare']) expect(librarySection(p), p).toBe('catalog')
  })

  it('the pipeline list and each pipeline page are the pipelines tab', () => {
    for (const p of ['/pipelines', '/pipelines/clashes-to-rfis']) expect(librarySection(p), p).toBe('pipelines')
  })

  it('other pages have no tab, and a shared prefix is not a match', () => {
    for (const p of ['/', '/login', '/mcp-test', '/health', '', '/catalogue', '/pipelines-old', '/agentsx']) expect(librarySection(p), p).toBeNull()
  })

  it('the catalog is the first tab, the pipelines the second', () => {
    expect(LIBRARY_TABS.map((t) => [t.id, t.href])).toEqual([
      ['catalog', '/catalog'],
      ['pipelines', '/pipelines'],
    ])
  })
})
