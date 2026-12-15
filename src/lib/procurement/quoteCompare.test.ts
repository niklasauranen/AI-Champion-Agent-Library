// The quote-comparison tool: the skill's line rules, and the scores (price, delivery_time, technical_compliance from
// the quotes; other criteria from the engineer), totals and leader. The sample's answer key is in
// scripts/ddc-alignment.quote-comparison.test.ts.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { QuoteInputError, codeOf, lineFlags, lowestComparable, parseQuoteInput, quoteBasis, scoreQuotes, scoresSection } from './quoteCompare'

const SAMPLE = readFileSync('data/tryitout-prompts/quote-comparison/sample-quotes.txt', 'utf8')

const quote = (letter: string, head: Record<string, string>, rows: string[]) =>
  [`## QUOTE ${letter}`, ...Object.entries(head).map(([k, v]) => `${k}: ${v}`), 'rfq_line,offered_item,qty,unit,unit_price', ...rows].join('\n')
const BASE = { currency: 'EUR', vat: 'excluded', delivery_terms: 'DAP site' }

function input(quotes: string[], criteria = 'price,60\ndelivery_time,40', scores = '') {
  return [
    '## RFQ',
    'rfq_line,description,qty,unit',
    'X-1,Valve DN15,10,pcs',
    'X-2,Pipe 22 mm,100,m',
    ...quotes,
    '## CRITERIA',
    'criterion,weight',
    criteria,
    ...(scores ? ['## SCORES', scores] : []),
  ].join('\n')
}

describe('the skill rules', () => {
  it('the code is the first word with a digit', () => {
    expect(codeOf('Circulation pump 25-60')).toBe('25-60')
    expect(codeOf('Pipe clamp 22 pack of 10')).toBe('22')
    expect(codeOf('Brass ball valve DN22')).toBe('DN22')
    expect(codeOf('No code here')).toBe('')
  })

  it('UNIT-DIFF alone when the unit differs; QTY-DIFF only with the same unit; BASIS-DIFF from the basis', () => {
    const p = parseQuoteInput(
      input([
        quote('A', { supplier: 'S1', ...BASE, lead_time_days: '5' }, ['X-1,Valve DN15,10,pcs,4.00', 'X-2,Pipe 22,100,m,2.00']),
        quote('B', { supplier: 'S2', ...BASE, lead_time_days: '5' }, ['X-1,Valve DN15,8,pcs,3.00', 'X-2,Pipe 22,10,bundle10,15.00']),
        quote('C', { supplier: 'S3', ...BASE, currency: 'SEK', lead_time_days: '5' }, ['X-1,Valve DN20,10,pcs,40.00']),
      ]),
    )
    const flags = Object.fromEntries(lineFlags(p).map((f) => [`${f.line} ${f.letter}`, f.flags]))
    expect(flags).toEqual({
      'X-1 A': 'OK',
      'X-1 B': 'QTY-DIFF',
      'X-1 C': 'ITEM-SUBSTITUTE, BASIS-DIFF',
      'X-2 A': 'OK',
      'X-2 B': 'UNIT-DIFF',
      'X-2 C': 'NOT-QUOTED',
    })
    expect(quoteBasis(p.quotes).map((b) => `${b.quote} ${b.basis_vs_first} ${b.rankable}`)).toEqual(['A first Y', 'B same Y', 'C differs: currency N'])
    expect([...lowestComparable(p, lineFlags(p))].map(([k, v]) => `${k} ${v.lowest}`)).toEqual(['X-1 n/a', 'X-2 n/a'])
  })

  it('an input without the sections is refused, with the reason', () => {
    expect(() => parseQuoteInput('hello')).toThrow(QuoteInputError)
    expect(() => parseQuoteInput('## RFQ\nrfq_line,description,qty,unit\nX-1,a,1,pcs\n')).toThrow(/no ## QUOTE/)
  })
})

describe('scores and totals', () => {
  it('a new quote without engineer scores: references is left out for all, the weights rescaled, and it says so', () => {
    const withD = SAMPLE.replace('## CRITERIA', `${quote('D', { supplier: 'SynSupplier D', ...BASE, lead_time_days: '20' }, [
      'R-01,Copper pipe 22,120,m,9.60',
      'R-02,Brass ball valve DN22,8,pcs,18.00',
      'R-03,Mineral wool shell 22,120,m,3.00',
      'R-04,Circulation pump 25-60,2,pcs,280.00',
      'R-05,Pipe clamp 22,100,pcs,0.80',
    ])}\n## CRITERIA`)
    const r = scoreQuotes(parseQuoteInput(withD))
    expect(r.eligible).toEqual(['A', 'B', 'D'])
    expect(r.leftOut.get('references')).toBe('no engineer score for D in ## SCORES')
    // price over R-01, R-02, R-04: A 1902.00, B 1889.60, D 120x9.60 + 8x18.00 + 2x280.00 = 1856.00 (lowest)
    expect(Object.fromEntries(r.scores.get('price')!)).toEqual({ A: 9.76, B: 9.82, D: 10 })
    expect(Object.fromEntries(r.scores.get('delivery_time')!)).toEqual({ A: 7.14, B: 10, D: 5 })
    expect(Object.fromEntries(r.scores.get('technical_compliance')!)).toEqual({ A: 10, B: 6, D: 10 })
    // weights 50, 20, 20 (references' 10 left out): A (9.76x50 + 7.14x20 + 10x20)/90 = 9.23, B (9.82x50 + 10x20 + 6x20)/90 = 9.01,
    // D (10x50 + 5x20 + 10x20)/90 = 8.89
    expect(Object.fromEntries([...r.totals].map(([l, t]) => [l, t.total]))).toEqual({ A: 9.23, B: 9.01, D: 8.89 })
    expect(r.leader).toBe('A (9.23)')
    const section = scoresSection(parseQuoteInput(withD), r)
    expect(section).toContain('| references (left out) | 10 | 8 | 3 | not scored | no score given |')
    expect(section).toContain('- references left out: no engineer score for D in ## SCORES')
    expect(section).toContain('left out of the totals: references (weight 10); the other weights are rescaled')
  })

  it('engineer scores for a criterion the tool scores are not used, and the section says so', () => {
    const r = scoreQuotes(
      parseQuoteInput(
        input(
          [
            quote('A', { supplier: 'S1', ...BASE, lead_time_days: '10' }, ['X-1,Valve DN15,10,pcs,4.00', 'X-2,Pipe 22,100,m,2.00']),
            quote('B', { supplier: 'S2', ...BASE, lead_time_days: '5' }, ['X-1,Valve DN15,10,pcs,5.00', 'X-2,Pipe 22,100,m,2.00']),
          ],
          'price,60\ndelivery_time,40',
          'criterion,A,B\nprice,1,1',
        ),
      ),
    )
    // price: A 240, B 250 -> A 10, B 9.6; delivery: A 5, B 10. A (600+200)/100 = 8, B (576+400)/100 = 9.76
    expect(Object.fromEntries([...r.totals].map(([l, t]) => [l, t.total]))).toEqual({ A: 8, B: 9.76 })
    expect(r.working).toContain('## SCORES rows for price are not used: the tool scores these from the quotes')
  })

  it('equal totals are a tie; no like-for-like line leaves price out', () => {
    const tie = scoreQuotes(
      parseQuoteInput(
        input([
          quote('A', { supplier: 'S1', ...BASE, lead_time_days: '5' }, ['X-1,Valve DN15,10,pcs,4.00', 'X-2,Pipe 22,100,m,2.00']),
          quote('B', { supplier: 'S2', ...BASE, lead_time_days: '5' }, ['X-1,Valve DN15,10,pcs,4.00', 'X-2,Pipe 22,100,m,2.00']),
        ]),
      ),
    )
    expect(tie.leader).toBe('tie: A, B (10.00)')
    const none = scoreQuotes(
      parseQuoteInput(
        input([
          quote('A', { supplier: 'S1', ...BASE, lead_time_days: '5' }, ['X-1,Valve DN15,10,pcs,4.00']),
          quote('B', { supplier: 'S2', ...BASE, lead_time_days: '10' }, ['X-2,Pipe 22,100,m,2.00']),
        ]),
      ),
    )
    expect(none.leftOut.get('price')).toBe('no RFQ line is offered like-for-like by every eligible quote')
    expect(Object.fromEntries([...none.totals].map(([l, t]) => [l, t.total]))).toEqual({ A: 10, B: 5 })
  })

  it('only quotes on the first basis are scored; with none on it, nothing is', () => {
    const r = scoreQuotes(parseQuoteInput(SAMPLE))
    expect([...r.notScored.keys()]).toEqual(['C'])
    expect(scoresSection(parseQuoteInput(SAMPLE), r)).toContain('| total | - | 9.19 | 8.50 | not scored |')
  })
})
