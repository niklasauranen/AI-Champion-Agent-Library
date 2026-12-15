// Row references of the agents with a tool check (rowReference.ts, docs/tryitout-post-run-check.md "Rows the agent
// left out"), on every shipped example: the anchor's ids, and the gap fill of a result that left the last item out.
import { describe, it, expect } from 'vitest'
import { POST_RUN_CHECKS, RESULT_COMPLETIONS, runPostRunCheck } from './postRunCheck'
import { ROW_REFERENCES, anchorFor, rowReferenceFor } from './rowReference'
import { loadTryItOutExample } from '../tryItOutExample'
import { runCli as quoteCli } from '$lib/procurement/quoteResult'
import { runCli as spoolCli } from '$lib/spooling/cutResult'

const enc = (s: string) => new TextEncoder().encode(s)
const dec = (b: Uint8Array) => new TextDecoder().decode(b)
const SLUGS = [...POST_RUN_CHECKS.keys()]

// Agents without a saved example result: the tool's own result stands in for a correct one.
const REFERENCE: Record<string, (input: string) => string> = {
  'quote-comparison': (input) => quoteCli(input).out,
  'spooling-and-cutting': (input) => spoolCli(input).out,
}

async function example(slug: string) {
  const ex = (await loadTryItOutExample(slug))!
  const input = ex.file!.text
  return { task: ex.task, input, result: ex.result?.text ?? REFERENCE[slug]?.(input) ?? '' }
}

/** The result without the lines of one item: all of them, or only the first. */
function without(result: string, id: string, all: boolean): string {
  const of = (l: string) => {
    const t = l.trim()
    return t.startsWith(`| ${id} |`) || t.startsWith(`${id},`) || t.startsWith(`${id} `) || t.includes(`| ${id}:`)
  }
  const lines = result.split('\n')
  const first = lines.findIndex(of)
  return lines.filter((l, i) => (all ? !of(l) : i !== first)).join('\n')
}

describe('row references', () => {
  it('every agent with a tool check has one', () => {
    expect(SLUGS.filter((s) => !ROW_REFERENCES.has(s))).toEqual([])
  })

  it.each(SLUGS)('%s: the ids are the example’s items in input order, and the anchor names them all', async (slug) => {
    const ex = await example(slug)
    const ref = rowReferenceFor(slug, ex.input, ex.task)!
    expect(ref.ids.length).toBeGreaterThan(2)
    expect(new Set(ref.ids).size).toBe(ref.ids.length)
    const anchor = anchorFor(slug, ex.input, ex.task)!
    expect(anchor).toContain(`${ref.ids.join(', ')}. Every section of the result`)
  })

  it('an input the tool cannot read: no reference and no anchor, never a throw', () => {
    for (const slug of SLUGS) {
      expect(rowReferenceFor(slug, 'not the format', ''), slug).toBeNull()
      expect(anchorFor(slug, 'not the format', ''), slug).toBeNull()
    }
    expect(rowReferenceFor('demo-rfi-triage', 'x', 'y')).toBeNull()
  })
})

describe('gap fill on the shipped examples', () => {
  // scope-rule-drafter: the outcome of a sentence is partly the agent's judgement, so the tool fills nothing.
  const FILLED = SLUGS.filter((s) => s !== 'scope-rule-drafter')

  it.each(FILLED.flatMap((s) => [[s, 'one line'] as const, [s, 'every line'] as const]))(
    '%s, the last item left out (%s): completed, the check passes, the agent’s output kept as written',
    async (slug, how) => {
      const ex = await example(slug)
      const ref = rowReferenceFor(slug, ex.input, ex.task)!
      const last = ref.ids.at(-1)!
      const cut = without(ex.result, last, how === 'every line')
      const input = { task: ex.task, upload: ex.input, files: { 'result.md': enc(cut) } }
      const r = runPostRunCheck(slug, input)
      // bms: the first line of P-06 is in a section the check does not read; the check passes as it is, no fill.
      // quote-comparison, spooling-and-cutting: the first line of the item is a working line the check does not read.
      if (POST_RUN_CHECKS.get(slug)!(input).status === 'match') {
        expect(r.check!.summary).not.toContain('left out')
        if (!RESULT_COMPLETIONS.has(slug)) expect(r.files.some((f) => f.name === 'result.agent.md')).toBe(false)
        return
      }
      expect(r.check!.status, r.events.join('\n')).toBe('match')
      expect(r.check!.summary).toContain(`the agent left out (${last})`)
      const byName = Object.fromEntries(r.files.map((f) => [f.name, dec(f.bytes)]))
      expect(byName['result.agent.md']).toBe(cut)
      const completed = byName['result.md']
      // The first line, or the second under the note of a tool that also completes the result (RESULT_COMPLETIONS).
      expect(completed.split('\n\n').slice(0, 2).some((p) => p.startsWith(`Completed by the tool: the agent left out item ${last}.`))).toBe(true)
      expect(completed).toContain(last)
      // The report comes first and says what was added; the feed says it too.
      expect(r.files[0].name).toBe(r.check!.file)
      expect(byName[r.check!.file!]).toContain('## Rows the agent left out')
      expect(r.events.some((e) => e.includes(`the agent left out ${last}; the tool added the lines`))).toBe(true)
    },
  )

  it('the saved results themselves are complete: no fill, no copy', async () => {
    for (const slug of FILLED) {
      const ex = await example(slug)
      const r = runPostRunCheck(slug, { task: ex.task, upload: ex.input, files: { 'result.md': enc(ex.result) } })
      expect(r.check!.status, slug).toBe('match')
      expect(r.check!.summary, slug).not.toContain('left out')
      // A tool that completes the result keeps the agent's copy anyway; the others leave the result as it is.
      if (!RESULT_COMPLETIONS.has(slug)) expect(r.files.map((f) => f.name), slug).not.toContain('result.agent.md')
    }
  })
})
