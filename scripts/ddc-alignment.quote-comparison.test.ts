// Phase 32-03: quote-comparison entry, SKILL.md and sample stay consistent with
// docs/ddc-alignment/quote-comparison.md (answer key section 8), the scoring tool and the corrected helper.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { formatReport, parseScoreText } from './bid-weighted-score'
import { rankBids } from '../src/lib/procurement/weightedScore'
import { parseQuoteInput, scoreQuotes } from '../src/lib/procurement/quoteCompare'

const dir = 'data/tryitout-prompts/quote-comparison'
const skill = readFileSync(`${dir}/SKILL.md`, 'utf8')
const sample = readFileSync(`${dir}/sample-quotes.txt`, 'utf8')
const entry = readFileSync('data/agents/quote-comparison.yaml', 'utf8')
const spec = readFileSync('docs/ddc-alignment/quote-comparison.md', 'utf8')

describe('quote-comparison alignment', () => {
  it('the tool scores the sample as the answer key: A 9.19, B 8.50, C not scored, leader A', () => {
    const input = parseQuoteInput(sample)
    const r = scoreQuotes(input)
    expect(r.eligible).toEqual(['A', 'B'])
    expect(Object.fromEntries([...r.scores].map(([c, m]) => [c, Object.fromEntries(m)]))).toEqual({
      price: { A: 9.93, B: 10 },
      delivery_time: { A: 7.14, B: 10 },
      technical_compliance: { A: 10, B: 6 },
      references: { A: 8, B: 3 },
    })
    expect(Object.fromEntries(r.totals)).toEqual({ A: { total: 9.19, rank: 1 }, B: { total: 8.5, rank: 2 } })
    expect(r.notScored.get('C')).toBe('not scored: currency, vat, delivery_terms differ from quote A')
    expect(r.leader).toBe('A (9.19)')
    for (const n of ['9.93', '7.14', '9.19', '8.50', '1902.00', '1889.60']) expect(spec).toContain(n)
  })

  it('weighted and unweighted leaders differ on engineer scores for every criterion (the skill bug, scripts/bid-weighted-score.ts)', () => {
    const scored = '## CRITERIA\ncriterion,weight\nprice,50\ndelivery_time,20\ntechnical_compliance,20\nreferences,10\n## SCORES\ncriterion,A,B,C\nprice,6,9,5\ndelivery_time,5,8,9\ntechnical_compliance,9,4,8\nreferences,8,3,4\n'
    const p = parseScoreText(scored)
    expect(rankBids(p.criteria, p.bids)).toEqual([
      { id: 'B', total: 7.2, rank: 1 },
      { id: 'A', total: 6.6, rank: 2 },
      { id: 'C', total: 6.3, rank: 3 },
    ])
    expect(formatReport(p)).toContain('B | 7.20 | 1')
    const unweighted = p.bids
      .map((b) => ({ id: b.id, s: Object.values(b.scores).reduce((x, y) => x + y, 0) }))
      .sort((a, b) => b.s - a.s)
    expect(unweighted[0].id).toBe('A')
    for (const n of ['6.60', '7.20', '6.30']) expect(spec).toContain(n)
  })

  it('the sample is labelled synthetic and has 5 RFQ lines and 3 quotes', () => {
    expect(sample.split('\n')[0]).toMatch(/^# SYNTHETIC SAMPLE/)
    expect((sample.match(/^R-0\d,/gm) ?? []).length).toBe(19) // 5 RFQ + 5 A + 4 B + 5 C
    expect((sample.match(/^## QUOTE /gm) ?? []).length).toBe(3)
    // The engineer scores only what the quotes cannot answer.
    expect(sample).toMatch(/## SCORES\ncriterion,A,B,C\nreferences,8,3,4\s*$/)
  })

  it('SKILL.md keeps the tool placeholder, the draft label and the no-arithmetic rule', () => {
    expect(skill).toContain('to compute (tool)')
    expect(skill).toContain('DRAFT recommendation for engineer review')
    expect(skill).toContain('pending tool totals')
    expect(skill).toContain('no arithmetic, no decision')
    expect(skill).not.toMatch(/no scoring, no supplier recommendation/)
    expect(skill).toContain('## Criteria and scores')
    expect(skill).toContain('`price`, `delivery_time` and `technical_compliance`: every cell is exactly `to compute (tool)`')
  })

  it('entry states A-02, the helper and the draft recommendation', () => {
    expect(entry).toContain('A-02')
    expect(entry).toContain('scripts/bid-weighted-score.ts')
    expect(entry).toContain('scripts/quote-compare.ts')
    expect(entry).toContain('draft for engineer review')
  })

  it('contains no MCP, LVI-INFO, Prysmian or Rakennustieto text and no forbidden source token', () => {
    const forbidden = new RegExp('\\bMCP|\\bLVI|\\bST' + 'K|Prysmian|Rakennustieto', 'i')
    for (const t of [skill, sample, entry]) expect(t).not.toMatch(forbidden)
  })
})
