// The spooling-and-cutting tool: first-fit decreasing per dn + material, segments longer than their stock, mixed stock
// lengths, and the check and completion of a result.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { SegmentInputError, cutPlan, parseSegments, stockPiecesCell } from './cutPlan'
import { checkCutResult, completeCutResult, runCli } from './cutResult'

const SAMPLE = readFileSync('data/tryitout-prompts/spooling-and-cutting/sample-segments.txt', 'utf8')
const KEY = readFileSync('data/tryitout-prompts/spooling-and-cutting/example-result.md', 'utf8')
const segs = (rows: string[]) => parseSegments(['## SEGMENTS', 'seg_id,spool_id,dn,material,length_mm,stock_mm,remainder_mm', ...rows].join('\n'))

describe('cut plan', () => {
  it('packs longest first into the first stock piece that still fits', () => {
    const plan = cutPlan(segs(['S-1,SP,22,cu,3000,6000,', 'S-2,SP,22,cu,2500,6000,', 'S-3,SP,22,cu,3500,6000,', 'S-4,SP,22,cu,2000,6000,', 'S-5,SP,22,cu,1000,6000,']))
    // 3500 -> piece 1; 3000 -> piece 2; 2500 -> piece 1 (6000); 2000 -> piece 2 (5000); 1000 -> piece 2 (6000)
    expect(plan[0].pieces.map((p) => [p.segments.map((s) => s.seg_id).join(' '), p.used, p.offcut])).toEqual([
      ['S-3 S-2', 6000, 0],
      ['S-1 S-4 S-5', 6000, 0],
    ])
    expect(stockPiecesCell(plan[0])).toBe('2')
  })

  it('a segment longer than its stock is not packed; different stock lengths in a group are packed apart', () => {
    const plan = cutPlan(segs(['S-1,SP,40,steel,7000,6000,', 'S-2,SP,40,steel,4000,6000,', 'S-3,SP,40,steel,5000,12000,', 'S-4,SP,40,steel,3000,6000,']))
    expect(plan[0].notPacked.map((s) => s.seg_id)).toEqual(['S-1'])
    expect(stockPiecesCell(plan[0])).toBe('2 x 6000, 1 x 12000 (S-1 not packed)')
  })

  it('the sample: one stock piece per group, P-04 not packed', () => {
    expect(cutPlan(parseSegments(SAMPLE)).map(stockPiecesCell)).toEqual(['1', '1 (P-04 not packed)', '1'])
  })

  it('a bad input is refused with the reason', () => {
    expect(() => parseSegments('hello')).toThrow(SegmentInputError)
    expect(() => segs(['S-1,SP,22,cu,abc,6000,'])).toThrow(/length_mm is not a positive number/)
    expect(runCli('hello').code).toBe(2)
  })
})

describe('check and completion of a result', () => {
  it('the answer key matches; a wrong cell or a missing segment does not', () => {
    const s = parseSegments(SAMPLE)
    expect(checkCutResult(s, KEY)).toEqual([])
    expect(checkCutResult(s, KEY.replace('| P-03 | SP-A | 28 |', '| P-03 | SP-B | 28 |'))).toEqual(['P-03: spool_id is "SP-B" in Cut list, the tool says "SP-A"'])
    expect(checkCutResult(s, KEY.replace('| 50 | steel | P-06 | 3100 |', '| 50 | steel | P-06 | 3000 |'))).toEqual([
      '50|steel: lengths_mm is "3000" in Cut groups, the tool says "3100"',
    ])
  })

  it('fills the stock pieces and the cut plan, marks the long segment, moves the segment checks, keeps CRLF', () => {
    const c = completeCutResult(parseSegments(SAMPLE), KEY.replace(/\n/g, '\r\n'))!
    expect(c.changes).toEqual(['the stock pieces in Cut groups', 'the cut plan per stock piece (Cut plan (tool))'])
    expect(c.text).toContain('| 28 | copper | P-03, P-04 | 2400, 6200 | 1 (P-04 not packed) |')
    expect(c.text).toContain('| P-04 | SP-B | 28 | copper | 6200 | 5000 | - | longer than stock, not packed |')
    expect(c.text).toContain('| 22 | copper | 1 | 5000 | P-01, P-05, P-02 | 1850, 950, 720 | 3520 | 1480 |')
    expect(c.text).toContain('- Stock pieces and cut nesting per group: computed by the tool, see Cut plan (tool)')
    expect(c.text).toContain('- P-04: length exceeds stock; needs a joint or longer stock (engineer); not packed by the tool')
    expect(c.text).not.toContain('to compute (tool)')
    expect(c.text).not.toContain('## Segment checks')
    expect(c.text.split('\r\n').length).toBeGreaterThan(10)
    expect(c.text.replace(/\r\n/g, '')).not.toContain('\n')
    expect(c.working!.startsWith('## Segment checks')).toBe(true)
    expect(c.working).toContain('P-06 spool=SP-C')
    // The order of the sections stays: Cut groups, the plan, then the open items.
    const at = (h: string) => c.text.indexOf(h)
    expect(at('## Cut list') < at('## Cut groups') && at('## Cut groups') < at('## Cut plan (tool)') && at('## Cut plan (tool)') < at('## Open items')).toBe(true)
  })

  it('a result without the tables is left alone', () => {
    expect(completeCutResult(parseSegments(SAMPLE), 'just text')).toBeNull()
  })
})
