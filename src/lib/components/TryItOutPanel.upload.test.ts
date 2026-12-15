// @vitest-environment jsdom
// The upload preview (docs/tryitout-example.md, "Upload preview"): the file bar shows only the attached file's name, and
// a visitor's own upload is shown as tables with its format check as soon as it is attached. A new file, so the
// existing TryItOutPanel tests stay unmodified (src/lib/mcptest/criteria.test.ts).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/svelte'
import TryItOutPanel from './TryItOutPanel.svelte'
import { installFakeJobApi, type InstalledFakeJobApi } from '$lib/testing/fakeJobApi'
import { expectNoAxeViolations } from '$lib/testing/axe'
import { UPLOAD_LIMIT_BYTES } from '$lib/inputFormat'

vi.mock('$app/navigation', () => ({
  replaceState: (url: string | URL) => {
    const target = url instanceof URL ? url : new URL(url, window.location.origin)
    window.history.replaceState({}, '', target)
  },
}))

let api: InstalledFakeJobApi | undefined
beforeEach(() => {
  api = installFakeJobApi()
})
afterEach(() => {
  api?.uninstall()
  api = undefined
  window.history.replaceState({}, '', '/')
})

const example = {
  task: 'Compare the quotes',
  file: { name: 'sample-x.txt', text: '# SAMPLE\n## ITEMS\nid,name,qty\nA,x,1\n## RULES\nrules:1: keep' },
  result: { label: 'From the helper. Not a model run.', text: '## Result\n| a |\n|---|\n| 1 |' },
}

const fileName = (c: HTMLElement) => c.querySelector('[data-testid="tryitout-file-name"]')!.textContent!.trim()
const summaries = (c: HTMLElement) => Array.from(c.querySelectorAll('details > summary')).map((s) => s.textContent!.trim())
const formatCheck = (c: HTMLElement) => c.querySelector('[data-testid="tryitout-format-check"]')
function button(c: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(c.querySelectorAll('button')).find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined
}
async function attach(c: HTMLElement, file: File) {
  const input = c.querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await fireEvent.change(input)
}

describe('TryItOutPanel file bar', () => {
  it('shows only the attached file name: the example, none, then the upload', async () => {
    const { container } = render(TryItOutPanel, { props: { agentId: 'demo', example } })
    expect(fileName(container)).toBe('sample-x.txt')
    await fireEvent.click(button(container, 'Remove')!)
    expect(fileName(container)).toBe('Choose a file…')
    await attach(container, new File(['id,name,qty\nB,y,2'], 'mine.csv'))
    expect(fileName(container)).toBe('mine.csv')
    expect(container.textContent).not.toMatch(/No file chosen|Choose File/)
  })

  it('the native input still carries the label and opens on click (it lies over the bar)', () => {
    const { container, getByLabelText } = render(TryItOutPanel, { props: { agentId: 'demo' } })
    const input = getByLabelText('Attach a file (optional)') as HTMLInputElement
    expect(input.type).toBe('file')
    expect(input.className).toMatch(/absolute inset-0/)
    expect(fileName(container)).toBe('Choose a file…')
  })
})

describe('TryItOutPanel upload preview', () => {
  it('a matching upload: "View uploaded file" replaces "View example input", open, as tables, with a passing check', async () => {
    const { container } = render(TryItOutPanel, { props: { agentId: 'demo', example } })
    expect(summaries(container)[0]).toBe('View example input (sample-x.txt)')
    await attach(container, new File(['## ITEMS\nid,name,qty\nB,y,2\nC,z,3\n## RULES\nrules:1: x'], 'mine.txt'))
    await waitFor(() => expect(formatCheck(container)).not.toBeNull())
    expect(summaries(container)[0]).toBe('View uploaded file (mine.txt)')
    expect(summaries(container)).not.toContain('View example input (sample-x.txt)')
    const details = container.querySelector('details') as HTMLDetailsElement
    expect(details.open).toBe(true)
    expect(Array.from(details.querySelectorAll('tbody tr')).map((r) => r.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['B y 2', 'C z 3'])
    expect(formatCheck(container)!.textContent).toMatch(/Format check: the same sections and columns as the example input/)
    await expectNoAxeViolations(container)
  })

  it('a malformed upload: problems listed by line and the rows marked in the table', async () => {
    const { container } = render(TryItOutPanel, { props: { agentId: 'demo', example } })
    await attach(container, new File(['## ITEMS\nid,name\nB,y\nC,z,3'], 'bad.txt'))
    await waitFor(() => expect(formatCheck(container)).not.toBeNull())
    const check = formatCheck(container)!.textContent!.replace(/\s+/g, ' ')
    expect(check).toContain('Format check: 3 problems, compared with the example input')
    expect(check).toContain('Section ## RULES is missing (the example has it).')
    expect(check).toContain('Line 2: Header is missing the column qty')
    expect(check).toContain('Line 4: 3 values; the header on line 2 has 2 columns.')
    expect(check).toContain('You can still run the agent')
    const marked = Array.from(container.querySelectorAll('tbody tr[data-issue="error"]'))
    expect(marked.map((r) => r.textContent!.replace(/\s+/g, ' ').trim())).toEqual([expect.stringMatching(/^line 4, format error: 3 values.* C z 3$/)])
    expect(container.querySelector('thead tr')!.className).toContain('bg-red-50')
    expect(button(container, 'Run')!.disabled).toBe(false)
    await expectNoAxeViolations(container)
  })

  it("an example's optional section may be left out of the upload", async () => {
    const { container } = render(TryItOutPanel, { props: { agentId: 'demo', example: { ...example, optionalSections: ['RULES'] } } })
    await attach(container, new File(['## ITEMS\nid,name,qty\nB,y,2'], 'mine.txt'))
    await waitFor(() => expect(formatCheck(container)).not.toBeNull())
    expect(formatCheck(container)!.textContent).toMatch(/the same sections and columns as the example input/)
  })

  it('without an example only the rows are checked', async () => {
    const { container } = render(TryItOutPanel, { props: { agentId: 'demo' } })
    await attach(container, new File(['a,b\n1,2'], 'x.csv'))
    await waitFor(() => expect(formatCheck(container)).not.toBeNull())
    expect(formatCheck(container)!.textContent).toMatch(/every row has as many values as its header/)
    expect(summaries(container)).toEqual(['View uploaded file (x.csv)'])
  })

  it('a non-text or oversized file: the problem, no table', async () => {
    const { container } = render(TryItOutPanel, { props: { agentId: 'demo', example } })
    await attach(container, new File([new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])], 'book.xlsx'))
    await waitFor(() => expect(formatCheck(container)).not.toBeNull())
    expect(formatCheck(container)!.textContent).toMatch(/not a plain text file/)
    expect(summaries(container)).not.toContain('View uploaded file (book.xlsx)')

    await attach(container, new File(['x'.repeat(UPLOAD_LIMIT_BYTES + 10)], 'big.txt'))
    await waitFor(() => expect(formatCheck(container)!.textContent).toMatch(/upload limit is 200 KB/))
    expect(container.querySelector('details[open]')).toBeNull()
  })

  it('"Use example file" brings the example view back', async () => {
    const { container } = render(TryItOutPanel, { props: { agentId: 'demo', example } })
    await attach(container, new File(['## ITEMS\nid,name,qty\nB,y,2\n## RULES\nrules:1: x'], 'mine.txt'))
    await waitFor(() => expect(formatCheck(container)).not.toBeNull())
    await fireEvent.click(button(container, 'Use example file')!)
    expect(formatCheck(container)).toBeNull()
    expect(fileName(container)).toBe('sample-x.txt')
    expect(summaries(container)[0]).toBe('View example input (sample-x.txt)')
  })
})
