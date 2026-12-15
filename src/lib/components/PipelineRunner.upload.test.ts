// @vitest-environment jsdom
// The pipeline's own-file field matches Try It Out (docs/pipelines.md): a bar with only the file name, and the visitor's
// file shown as tables with its format check against the example data.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/svelte'
import PipelineRunner from './PipelineRunner.svelte'
import { expectNoAxeViolations } from '$lib/testing/axe'
import { UPLOAD_LIMIT_BYTES } from '$lib/inputFormat'

vi.mock('$app/navigation', () => ({ replaceState: vi.fn(), goto: vi.fn() }))
afterEach(() => window.history.replaceState({}, '', '/'))

const DATA = '# SAMPLE\n## ELEMENTS\ntoken,ifc_class,size_mm\nE-01,IfcDuctSegment,250\n'
const pipeline = {
  steps: [
    { slug: 'scope-rule-drafter', title: 'Scope Rule Drafter', label: 'model: rules', task: 'Rules', runnable: true },
    { slug: 'ifc-ebom-compiler', title: 'IFC EBOM Compiler', label: 'model: E-BOM', task: 'Compile', runnable: true },
    { slug: 'product-sourcing-mbom', title: 'Product Sourcing MBOM', label: 'model: M-BOM', task: 'Match', runnable: true },
  ],
  handovers: ['rules-into-facts', 'ebom-lines-for-sourcing'],
  data: { name: 'sample-element-facts.txt', text: DATA },
  files: [],
}

const q = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)
const summaries = (c: HTMLElement) => Array.from(c.querySelectorAll('fieldset details > summary')).map((s) => s.textContent!.trim())
async function attach(c: HTMLElement, file: File) {
  const input = c.querySelector('#pipeline-file') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await fireEvent.change(input)
}

describe('PipelineRunner own file', () => {
  it('the bar shows only the file in use; the native input keeps its label', () => {
    const { container, getByLabelText } = render(PipelineRunner, { props: { pipeline } as never })
    expect(q(container, 'pipeline-file-name')!.textContent).toBe('sample-element-facts.txt')
    expect((getByLabelText('Attach your own file (same format as the example)') as HTMLInputElement).type).toBe('file')
    expect(container.textContent).not.toMatch(/No file chosen|Choose File/)
  })

  it('a malformed file: the bar names it, the check lists the problems, the rows are marked', async () => {
    const { container } = render(PipelineRunner, { props: { pipeline } as never })
    await attach(container, new File(['## ELEMENTS\ntoken,ifc_class\nE-01,IfcDuctSegment,250\n'], 'mine.txt'))
    await waitFor(() => expect(q(container, 'pipeline-format-check')).not.toBeNull())
    expect(q(container, 'pipeline-file-name')!.textContent).toBe('mine.txt')
    const check = q(container, 'pipeline-format-check')!.textContent!.replace(/\s+/g, ' ')
    expect(check).toContain('Format check: 2 problems, compared with the example input')
    expect(check).toContain('Line 2: Header is missing the column size_mm')
    expect(check).toContain('Line 3: 3 values; the header on line 2 has 2 columns.')
    expect(check).toContain('You can still run the pipeline')
    expect(summaries(container)).toEqual(['View uploaded file (mine.txt)'])
    expect(container.querySelectorAll('tr[data-issue="error"]')).toHaveLength(1)
    await expectNoAxeViolations(container)
  })

  it('a matching file passes; back to the example data hides the check', async () => {
    const { container, getByLabelText } = render(PipelineRunner, { props: { pipeline } as never })
    await attach(container, new File(['## ELEMENTS\ntoken,ifc_class,size_mm\nE-09,IfcPipeSegment,15\n'], 'ok.txt'))
    await waitFor(() => expect(q(container, 'pipeline-format-check')).not.toBeNull())
    expect(q(container, 'pipeline-format-check')!.textContent).toMatch(/the same sections and columns as the example input/)
    await fireEvent.click(getByLabelText(/Example data/))
    expect(q(container, 'pipeline-format-check')).toBeNull()
    expect(q(container, 'pipeline-file-name')!.textContent).toBe('sample-element-facts.txt')
    expect(summaries(container)).toEqual(['View the data (sample-element-facts.txt)'])
  })

  it('a file over the upload limit is reported and not attached', async () => {
    const { container } = render(PipelineRunner, { props: { pipeline } as never })
    await attach(container, new File(['x'.repeat(UPLOAD_LIMIT_BYTES + 1)], 'big.txt'))
    await waitFor(() => expect(q(container, 'pipeline-format-check')).not.toBeNull())
    expect(q(container, 'pipeline-format-check')!.textContent).toMatch(/upload limit is 200 KB/)
    expect(q(container, 'pipeline-file-name')!.textContent).toBe('sample-element-facts.txt')
  })
})
