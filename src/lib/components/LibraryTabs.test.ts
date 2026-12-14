// @vitest-environment jsdom
// The Agent catalog / Pipelines tabs under the top bar (LibraryTabs.svelte, docs/pipelines.md), alone and in the layout.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import LibraryTabs from './LibraryTabs.svelte'
import Layout from '../../routes/+layout.svelte'
import { expectNoAxeViolations } from '$lib/testing/axe'

const at = vi.hoisted(() => ({ url: new URL('http://localhost/catalog') }))
vi.mock('$app/state', () => ({
  page: {
    get url() {
      return at.url
    },
  },
}))

const tab = (c: HTMLElement, id: string) => c.querySelector(`[data-testid=library-tab-${id}]`) as HTMLAnchorElement

describe('LibraryTabs', () => {
  it('shows the catalog first and the pipelines second, as links in a labelled nav', async () => {
    const { container } = render(LibraryTabs, { props: { section: 'catalog', pathname: '/catalog' } })
    const nav = container.querySelector('nav[aria-label="Library sections"]')!
    expect(Array.from(nav.querySelectorAll('a')).map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['Agent catalog', '/catalog'],
      ['Pipelines', '/pipelines'],
    ])
    expect(container.querySelector('[role=tablist]')).toBeNull()
    await expectNoAxeViolations(container)
  })

  it('marks the section of the page: "page" on its list, "true" on its sub-pages, nothing on the other tab', () => {
    const list = render(LibraryTabs, { props: { section: 'pipelines', pathname: '/pipelines' } }).container
    expect(tab(list, 'pipelines').getAttribute('aria-current')).toBe('page')
    expect(tab(list, 'catalog').hasAttribute('aria-current')).toBe(false)

    const sub = render(LibraryTabs, { props: { section: 'catalog', pathname: '/agents/quote-comparison' } }).container
    expect(tab(sub, 'catalog').getAttribute('aria-current')).toBe('true')
    expect(tab(sub, 'pipelines').hasAttribute('aria-current')).toBe(false)
  })
})

describe('the layout places the tabs', () => {
  const empty = createRawSnippet(() => ({ render: () => '<p>page</p>' }))
  const mount = (path: string) => {
    at.url = new URL(`http://localhost${path}`)
    return render(Layout, { props: { data: { user: null }, children: empty } as never }).container
  }
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('between the top bar and the main content, on the pages of both sections', async () => {
    const c = mount('/pipelines/clashes-to-rfis')
    const tabs = c.querySelector('[data-testid=library-tabs]')!
    expect(tabs.previousElementSibling?.tagName).toBe('HEADER')
    expect(tabs.nextElementSibling?.tagName).toBe('MAIN')
    expect(tab(c, 'pipelines').getAttribute('aria-current')).toBe('true')
    await expectNoAxeViolations(c, { landmarks: true })
    document.body.innerHTML = ''
    expect(tab(mount('/catalog'), 'catalog').getAttribute('aria-current')).toBe('page')
  })

  it('not on sign-in or other pages outside both sections', () => {
    for (const p of ['/login', '/mcp-test']) expect(mount(p).querySelector('[data-testid=library-tabs]'), p).toBeNull()
  })
})
