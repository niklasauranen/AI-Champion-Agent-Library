// When the tool may complete a result (postRunCheck.ts tryGapFill, docs/tryitout-post-run-check.md "Rows the agent
// left out"): only items left out, and only when the check then passes on every cell.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { agentCopyName, runPostRunCheck } from './postRunCheck'
import { MAX_ARTIFACT_FILES } from './artifact'

const DIR = 'data/tryitout-prompts/warranty-register-check'
const INPUT = readFileSync(`${DIR}/sample-warranty-register.txt`, 'utf8')
const KEY = readFileSync(`${DIR}/example-result.md`, 'utf8')
const W07 = '| W-07 | - | - | - | Y | Y | Y | data-incomplete |'
const NO_W07 = KEY.replace(`${W07}\n`, '')
const enc = (s: string) => new TextEncoder().encode(s)
const dec = (b: Uint8Array) => new TextDecoder().decode(b)
const run = (files: Record<string, string>) =>
  runPostRunCheck('warranty-register-check', { task: 'Check the register', upload: INPUT, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, enc(v)])) })

describe('gap fill', () => {
  it('the last row left out: result.md completed in place with the note, the agent’s file kept as result.agent.md', () => {
    expect(NO_W07).not.toContain(W07)
    const r = run({ 'result.md': NO_W07 })
    expect(r.check).toEqual({
      status: 'match',
      summary: 'the Warranty register check table matches the warranty-status helper on every cell, after the tool added the 1 item the agent left out (W-07)',
      file: 'warranty-status-check.md',
    })
    expect(r.files.map((f) => f.name)).toEqual(['warranty-status-check.md', 'result.md', 'result.agent.md'])
    const byName = Object.fromEntries(r.files.map((f) => [f.name, dec(f.bytes)]))
    expect(byName['result.md']).toBe(
      `Completed by the tool: the agent left out item W-07. The tool added its lines with its own values, and the tool check passes on every cell. The agent's output as it wrote it is result.agent.md.\n\n${KEY}`,
    )
    expect(byName['result.agent.md']).toBe(NO_W07)
    const report = byName['warranty-status-check.md']
    expect(report).toContain('## Rows the agent left out')
    expect(report).toContain("## The check of the agent's output as written (result.agent.md)")
    expect(report).toContain('W-07: missing in result')
    expect(r.events[0]).toBe('helper check: ' + r.check!.summary)
    expect(r.events[1]).toBe("  the agent left out W-07; the tool added the lines from its own values (the agent's output as written: result.agent.md)")
  })

  it('a row left out AND a wrong cell: no fill, the result stays as the agent wrote it, the check lists both', () => {
    const wrong = NO_W07.replace('| W-02 | expiring-soon | 12 |', '| W-02 | expiring-soon | 13 |')
    const r = run({ 'result.md': wrong })
    expect(r.check!.status).toBe('differences')
    expect(r.files.map((f) => f.name)).toEqual(['warranty-status-check.md'])
    expect(r.events).toContain('  W-07: missing in result')
    expect(r.events).toContain('  W-02: days_remaining is "13", helper says "12"')
  })

  it('a wrong cell only: no fill', () => {
    const r = run({ 'result.md': KEY.replace('| W-02 | expiring-soon | 12 |', '| W-02 | expiring-soon | 13 |') })
    expect(r.check!.status).toBe('differences')
    expect(r.files.map((f) => f.name)).toEqual(['warranty-status-check.md'])
  })

  it('the output already has result.agent.md: no fill (nothing of the agent is overwritten)', () => {
    const r = run({ 'result.md': NO_W07, 'result.agent.md': 'mine' })
    expect(r.check!.status).toBe('differences')
    expect(r.files.map((f) => f.name)).toEqual(['warranty-status-check.md'])
  })

  it('at the artifact file limit: no fill, and the feed says why', () => {
    const files: Record<string, string> = { 'result.md': NO_W07 }
    for (let i = 0; files && Object.keys(files).length < MAX_ARTIFACT_FILES; i++) files[`f${i}.txt`] = 'x'
    const r = run(files)
    expect(r.check!.status).toBe('differences')
    expect(r.files.some((f) => f.name === 'result.agent.md')).toBe(false)
    expect(r.events).toContain('the agent left out W-07; not completed by the tool: the output is at the artifact limit')
  })

  it('the agent copy keeps the result’s extension', () => {
    expect(agentCopyName('result.md')).toBe('result.agent.md')
    expect(agentCopyName('result.txt')).toBe('result.agent.txt')
    expect(agentCopyName('result')).toBe('result.agent')
  })
})
