// The tool completes the result (RESULT_COMPLETIONS, docs/tryitout-post-run-check.md "The tool completes the result"):
// the files, the note, the report and the feed, and when it does not complete.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { MAX_ARTIFACT_FILES } from './artifact'
import { completionNote, runPostRunCheck, workingName } from './postRunCheck'

const enc = (s: string) => new TextEncoder().encode(s)
const dec = (b: Uint8Array) => new TextDecoder().decode(b)
const DIR = 'data/tryitout-prompts/quote-comparison'
const SAMPLE = readFileSync(`${DIR}/sample-quotes.txt`, 'utf8')
const KEY = readFileSync(`${DIR}/example-result.md`, 'utf8')
const run = (files: Record<string, string>, upload: string | null = SAMPLE) =>
  runPostRunCheck('quote-comparison', { task: 'Compare the attached quotes against the RFQ', upload, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, enc(v)])) })

describe('the tool completes the result', () => {
  it('the completed result replaces the agent’s, which is kept as written; the working lines get their own file', () => {
    const r = run({ 'result.md': KEY })
    expect(r.files.map((f) => f.name)).toEqual(['quote-compare-check.md', 'result.md', 'result.agent.md', 'result.working.md'])
    const by = Object.fromEntries(r.files.map((f) => [f.name, dec(f.bytes)]))
    expect(by['result.agent.md']).toBe(KEY)
    expect(by['result.md'].split('\n')[0]).toBe(
      completionNote(['the scores, totals and ranks in Criteria and scores', 'the leader in the draft recommendation'], 'result.working.md', 'result.agent.md'),
    )
    expect(by['result.md']).toContain('| total | - | 9.19 | 8.50 | not scored |')
    expect(by['result.working.md'].startsWith('## Line checks\n')).toBe(true)
    expect(by['quote-compare-check.md']).toContain('## Completed by the tool')
    expect(r.check).toEqual({
      status: 'match',
      summary: 'the quote basis and the per-line comparison match the quote-compare helper on every cell',
      file: 'quote-compare-check.md',
    })
    expect(r.events[1]).toBe(
      "  the tool filled in the scores, totals and ranks in Criteria and scores and the leader in the draft recommendation; the agent's working lines are in result.working.md (the agent's output as written: result.agent.md)",
    )
  })

  it('a result with differences is still completed: the numbers come from the input, the badge shows the differences', () => {
    const r = run({ 'result.md': KEY.replace('| 8.20 | UNIT-DIFF |', '| 8.20 | OK |') })
    expect(r.check!.status).toBe('differences')
    expect(dec(r.files.find((f) => f.name === 'result.md')!.bytes)).toContain('| total | - | 9.19 | 8.50 | not scored |')
  })

  it('a .txt result (the direct model call) gets .agent.txt and .working.txt', () => {
    expect(workingName('result.txt')).toBe('result.working.txt')
    expect(run({ 'result.txt': KEY }).files.map((f) => f.name)).toEqual(['quote-compare-check.md', 'result.txt', 'result.agent.txt', 'result.working.txt'])
  })

  it('not completed when the agent already wrote a file of that name, or at the artifact limit; the feed says why', () => {
    const taken = run({ 'result.md': KEY, 'result.working.md': 'mine' })
    expect(taken.files.map((f) => f.name)).toEqual(['quote-compare-check.md'])
    expect(taken.events).toContain('the tool did not complete the result: the output already has a file named result.working.md')
    const full: Record<string, string> = { 'result.md': KEY }
    for (let i = 0; full && Object.keys(full).length < MAX_ARTIFACT_FILES - 1; i++) full[`f${i}.txt`] = 'x'
    const limit = run(full)
    expect(limit.files.some((f) => f.name === 'result.agent.md')).toBe(false)
    expect(limit.events).toContain('the tool did not complete the result: the output is at the artifact limit')
  })

  it('an input the tool cannot read: not checked, not completed, and the feed says so', () => {
    const r = run({ 'result.md': KEY }, 'not the format')
    expect(r.check!.status).toBe('not-checked')
    expect(r.files.map((f) => f.name)).toEqual(['quote-compare-check.md'])
    expect(r.events).toContain('the tool could not complete the result: it could not read the input')
  })

  it('an agent without a completion is unchanged by it', () => {
    const r = runPostRunCheck('quote-comparison', { task: 't', upload: SAMPLE, files: { 'result.md': enc(KEY) } }, undefined, new Map())
    expect(r.files.map((f) => f.name)).toEqual(['quote-compare-check.md'])
  })
})
