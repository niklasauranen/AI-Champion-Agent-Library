// The quote-comparison result: the check against the tool and the completion (scores, totals, leader filled in, the
// line checks moved out), on the answer key.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseQuoteInput } from './quoteCompare'
import { checkQuoteResult, completeQuoteResult, runCli } from './quoteResult'

const DIR = 'data/tryitout-prompts/quote-comparison'
const SAMPLE = readFileSync(`${DIR}/sample-quotes.txt`, 'utf8')
const KEY = readFileSync(`${DIR}/example-result.md`, 'utf8')

describe('check', () => {
  it('the answer key matches the tool on every cell', () => {
    expect(checkQuoteResult(parseQuoteInput(SAMPLE), KEY)).toEqual([])
    expect(runCli(SAMPLE, KEY).code).toBe(0)
  })

  it('a wrong flag, a wrong lowest offer or a missing line is a mismatch', () => {
    const input = parseQuoteInput(SAMPLE)
    expect(checkQuoteResult(input, KEY.replace('| 8.20 | UNIT-DIFF |', '| 8.20 | OK |'))).toEqual(['R-05: B_flag is "OK", the tool says "UNIT-DIFF"'])
    expect(checkQuoteResult(input, KEY.replace('| BASIS-DIFF | B |', '| BASIS-DIFF | A |'))).toEqual(['R-01: lowest_comparable is "A", the tool says "B"'])
    const cut = KEY.split('\n').filter((l) => !l.startsWith('| R-05 |')).join('\n')
    expect(checkQuoteResult(input, cut)).toEqual(['Per-line comparison: 4 rows, the tool has 5', 'R-05: missing in Per-line comparison'])
    expect(checkQuoteResult(input, KEY.replace('| C | SynSupplier C | SEK |', '| C | SynSupplier C | EUR |'))).toEqual([
      'C: currency is "EUR", the tool says "SEK"',
    ])
  })
})

describe('completion', () => {
  it('fills the scores, totals, ranks and leader from the input, and moves the line checks out', () => {
    const c = completeQuoteResult(parseQuoteInput(SAMPLE), KEY)!
    expect(c.changes).toEqual(['the scores, totals and ranks in Criteria and scores', 'the leader in the draft recommendation'])
    expect(c.text).toContain('| price | 50 | 9.93 | 10.00 | not scored |')
    expect(c.text).toContain('| total | - | 9.19 | 8.50 | not scored |')
    expect(c.text).toContain('| rank | - | 1 | 2 | - |')
    expect(c.text).toContain('Leader among eligible quotes: A (9.19), the highest weighted total, computed by the tool')
    expect(c.text).not.toContain('to compute (tool)')
    expect(c.text).not.toContain('pending tool totals')
    expect(c.text).not.toContain('## Line checks')
    expect(c.working!.split('\n')[0]).toBe('## Line checks')
    expect(c.working).toContain('R-05 ok_letters=A lowest=n/a')
    // The other sections are the agent's, unchanged.
    for (const keep of ['## Quote basis', '## Per-line comparison', '## Scope gaps', 'gap: R-05 B UNIT-DIFF | offered in packs of 10, not per piece', '## Notes for the engineer'])
      expect(c.text).toContain(keep)
  })

  it('the scores come from the input, not from what the agent copied', () => {
    const wrongCopy = KEY.replace('| references | 10 | 8 | 3 | 4 |', '| references | 10 | 1 | 9 | 4 |')
    expect(completeQuoteResult(parseQuoteInput(SAMPLE), wrongCopy)!.text).toContain('| references | 10 | 8 | 3 | not scored |')
  })

  it('a result with none of the sections is left alone', () => {
    expect(completeQuoteResult(parseQuoteInput(SAMPLE), '# Something else\n\ntext')).toBeNull()
  })
})
