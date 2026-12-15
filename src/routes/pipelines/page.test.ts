// @vitest-environment jsdom
// The Pipelines tab's list (docs/pipelines.md, "Where pipelines are in the site"): one card per pipeline in the agent
// catalog's card style, with its steps, its agent count and an "Open pipeline" link that covers the whole card.
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/svelte'
import PipelinesPage from './+page.svelte'
import { expectNoAxeViolations } from '$lib/testing/axe'

const data = {
  pipelines: [
    {
      slug: 'clashes-to-rfis',
      title: 'Clashes to RFIs',
      summary: 'From the clash report to RFI drafts.',
      steps: [
        { slug: 'clash-prioritization', title: 'Clash Prioritization' },
        { slug: 'rfi-generation-from-findings', title: 'RFI Generation from Findings' },
      ],
    },
  ],
}

describe('pipelines list', () => {
  it('one card per pipeline: the title, the open link to its page, the agent count, each step linked to its agent', async () => {
    const { container } = render(PipelinesPage, { props: { data } as never })
    const cards = container.querySelectorAll('[data-testid=pipeline-card]')
    expect(cards).toHaveLength(1)
    const card = cards[0]
    expect(card.querySelector('h2')?.textContent?.trim()).toBe('Clashes to RFIs')
    const open = Array.from(card.querySelectorAll('a')).find((a) => a.textContent?.trim() === 'Open pipeline')!
    expect(open.getAttribute('href')).toBe('/pipelines/clashes-to-rfis')
    expect(open.getAttribute('aria-label')).toBe('Open pipeline: Clashes to RFIs')
    expect(card.textContent).toContain('2 agents')
    const steps = card.querySelector('ol[aria-label="Steps of Clashes to RFIs"]')!
    expect(Array.from(steps.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual([
      '/agents/clash-prioritization',
      '/agents/rfi-generation-from-findings',
    ])
    await expectNoAxeViolations(container)
  })

  it('the whole card opens the pipeline, as an agent card does; the step links stay above it', () => {
    const { container } = render(PipelinesPage, { props: { data } as never })
    const card = container.querySelector('[data-testid=pipeline-card]')!
    expect(card.className).toMatch(/\brelative\b/)
    const links = Array.from(card.querySelectorAll('a'))
    // One link covers the card (its ::after): the open link; no other link to the pipeline page.
    expect(links.filter((a) => a.getAttribute('href') === '/pipelines/clashes-to-rfis')).toHaveLength(1)
    const open = links.find((a) => a.textContent?.trim() === 'Open pipeline')!
    expect(open.className).toMatch(/after:absolute after:inset-0/)
    for (const step of card.querySelectorAll('ol a')) expect(step.className).toMatch(/\brelative z-10\b/)
  })

  it('says so when there is no pipeline', () => {
    const { container } = render(PipelinesPage, { props: { data: { pipelines: [] } } as never })
    expect(container.textContent).toContain('No pipelines yet.')
    expect(container.querySelector('[data-testid=pipeline-card]')).toBeNull()
  })
})
