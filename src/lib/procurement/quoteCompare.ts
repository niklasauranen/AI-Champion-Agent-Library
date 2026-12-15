// The quote-comparison agent's tool (own code, no I/O): reads the agent's input (## RFQ, ## QUOTE <letter>, ## CRITERIA,
// optional ## SCORES), works out the quote basis, the line flags and the lowest comparable offer with the skill's rules
// (data/tryitout-prompts/quote-comparison/SKILL.md), and scores the eligible quotes:
//   price                 10 x lowest / own price total over the RFQ lines every eligible quote offers like-for-like
//   delivery_time         10 x shortest / own lead_time_days
//   technical_compliance  10 x the share of RFQ lines the quote offers like-for-like (flag exactly OK)
//   any other criterion   the engineer's score from ## SCORES (0-10)
// Only quotes on the first quote's basis (currency, VAT, delivery terms) are scored. A criterion enters the totals
// only when every eligible quote has a score for it; otherwise it is left out for all and the weights are rescaled,
// so the totals stay comparable. Totals use the scores as shown (2 decimals), so they can be recomputed by hand.
import { rankBids, type Criterion } from './weightedScore'

export class QuoteInputError extends Error {}

export interface RfqLine {
  line: string
  description: string
  qty: string
  unit: string
}

export interface QuoteRow {
  offered_item: string
  qty: string
  unit: string
  unit_price: string
}

export interface Quote {
  letter: string
  supplier: string
  currency: string
  vat: string
  delivery_terms: string
  lead_time_days: string
  rows: Map<string, QuoteRow>
}

export interface QuoteInput {
  rfq: RfqLine[]
  quotes: Quote[]
  criteria: Criterion[]
  /** Engineer scores from ## SCORES: letter -> criterion -> score. */
  engineerScores: Map<string, Map<string, number>>
}

/** Criteria the tool scores from the quotes; every other criterion needs the engineer's score. */
export const TOOL_CRITERIA = ['price', 'delivery_time', 'technical_compliance'] as const

const lines = (text: string) => text.split(/\r?\n/).map((l) => l.trim())

function sections(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>()
  let current: string[] | null = null
  for (const l of lines(text)) {
    const h = /^##\s+(.+)$/.exec(l)
    if (h) {
      current = []
      out.set(h[1].trim().toUpperCase(), current)
    } else if (current && l !== '' && !l.startsWith('#')) current.push(l)
  }
  return out
}

function csv(rows: string[], cols: readonly string[], where: string): Record<string, string>[] {
  const csvRows = rows.filter((r) => r.includes(',') && !/^(supplier|currency|vat|delivery_terms|lead_time_days)\s*:/i.test(r))
  if (!csvRows.length) throw new QuoteInputError(`${where}: no CSV rows`)
  const head = csvRows[0].split(',').map((s) => s.trim())
  const idx = cols.map((c) => head.indexOf(c))
  const absent = cols.filter((_, i) => idx[i] < 0)
  if (absent.length) throw new QuoteInputError(`${where}: header lacks ${absent.join(', ')}`)
  return csvRows.slice(1).map((r) => {
    const cells = r.split(',').map((s) => s.trim())
    return Object.fromEntries(cols.map((c, i) => [c, cells[idx[i]] ?? '']))
  })
}

const num = (s: string): number | null => (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s.trim()) ? Number(s) : null)

export function parseQuoteInput(text: string): QuoteInput {
  const s = sections(text)
  const rfqRows = s.get('RFQ')
  if (!rfqRows) throw new QuoteInputError('no ## RFQ section')
  const rfq = csv(rfqRows, ['rfq_line', 'description', 'qty', 'unit'], '## RFQ').map((r) => ({
    line: r.rfq_line,
    description: r.description,
    qty: r.qty,
    unit: r.unit,
  }))
  const quotes: Quote[] = []
  for (const [name, rows] of s) {
    const m = /^QUOTE\s+(\S+)$/.exec(name)
    if (!m) continue
    const header = new Map<string, string>()
    for (const r of rows) {
      const kv = /^(supplier|currency|vat|delivery_terms|lead_time_days)\s*:\s*(.*)$/i.exec(r)
      if (kv) header.set(kv[1].toLowerCase(), kv[2].trim())
    }
    const qrows = csv(rows, ['rfq_line', 'offered_item', 'qty', 'unit', 'unit_price'], `## QUOTE ${m[1]}`)
    quotes.push({
      letter: m[1],
      supplier: header.get('supplier') ?? '',
      currency: header.get('currency') ?? '',
      vat: header.get('vat') ?? '',
      delivery_terms: header.get('delivery_terms') ?? '',
      lead_time_days: header.get('lead_time_days') ?? '',
      rows: new Map(qrows.map((r) => [r.rfq_line, { offered_item: r.offered_item, qty: r.qty, unit: r.unit, unit_price: r.unit_price }])),
    })
  }
  if (!quotes.length) throw new QuoteInputError('no ## QUOTE <letter> section')
  const critRows = s.get('CRITERIA')
  if (!critRows) throw new QuoteInputError('no ## CRITERIA section')
  const criteria = csv(critRows, ['criterion', 'weight'], '## CRITERIA').map((r) => {
    const w = num(r.weight)
    if (w === null || w < 0) throw new QuoteInputError(`## CRITERIA: weight of ${r.criterion} is not a number >= 0`)
    return { name: r.criterion, weight: w }
  })
  const engineerScores = new Map<string, Map<string, number>>(quotes.map((q) => [q.letter, new Map()]))
  const scoreRows = s.get('SCORES')
  if (scoreRows && scoreRows.length > 1) {
    const head = scoreRows[0].split(',').map((x) => x.trim())
    for (const r of scoreRows.slice(1)) {
      const cells = r.split(',').map((x) => x.trim())
      head.slice(1).forEach((letter, i) => {
        const v = num(cells[i + 1] ?? '')
        if (v !== null && v >= 0 && v <= 10) engineerScores.get(letter)?.set(cells[0], v)
      })
    }
  }
  return { rfq, quotes, criteria, engineerScores }
}

// ------------------------------------------------------------------ the skill's rules

export interface BasisRow {
  quote: string
  supplier: string
  currency: string
  vat: string
  delivery_terms: string
  lead_time_days: string
  basis_vs_first: string
  rankable: 'Y' | 'N'
}

export function quoteBasis(quotes: Quote[]): BasisRow[] {
  const first = quotes[0]
  return quotes.map((q, i) => {
    let basis = 'first'
    if (i > 0) {
      const differs = (['currency', 'vat', 'delivery_terms'] as const).filter((f) => q[f] !== first[f])
      basis = differs.length ? `differs: ${differs.join(', ')}` : 'same'
    }
    return {
      quote: q.letter,
      supplier: q.supplier,
      currency: q.currency,
      vat: q.vat,
      delivery_terms: q.delivery_terms,
      lead_time_days: q.lead_time_days,
      basis_vs_first: basis,
      rankable: basis.startsWith('differs') ? 'N' : 'Y',
    }
  })
}

/** The first word that contains a digit ("Circulation pump 25-60" gives "25-60"), or "". */
export const codeOf = (text: string): string => text.split(/\s+/).find((w) => /\d/.test(w)) ?? ''

export interface LineFlag {
  line: string
  letter: string
  price: string
  flags: string
}

export function lineFlags(input: QuoteInput, basis: BasisRow[] = quoteBasis(input.quotes)): LineFlag[] {
  const rankable = new Map(basis.map((b) => [b.quote, b.rankable]))
  const out: LineFlag[] = []
  for (const r of input.rfq) {
    for (const q of input.quotes) {
      const row = q.rows.get(r.line)
      if (!row) {
        out.push({ line: r.line, letter: q.letter, price: '-', flags: 'NOT-QUOTED' })
        continue
      }
      const unitSame = row.unit === r.unit
      const flags: string[] = []
      if (!unitSame) flags.push('UNIT-DIFF')
      if (unitSame && row.qty !== r.qty) flags.push('QTY-DIFF')
      if (codeOf(r.description) !== codeOf(row.offered_item)) flags.push('ITEM-SUBSTITUTE')
      if (rankable.get(q.letter) === 'N') flags.push('BASIS-DIFF')
      out.push({ line: r.line, letter: q.letter, price: row.unit_price, flags: flags.length ? flags.join(', ') : 'OK' })
    }
  }
  return out
}

/** Per RFQ line: the letters with an OK offer and the lowest of them (n/a for fewer than two). */
export function lowestComparable(input: QuoteInput, flags: LineFlag[]): Map<string, { ok: string[]; lowest: string }> {
  const out = new Map<string, { ok: string[]; lowest: string }>()
  for (const r of input.rfq) {
    const ok = flags.filter((f) => f.line === r.line && f.flags === 'OK').map((f) => f.letter)
    let lowest = 'n/a'
    if (ok.length >= 2) {
      const priced = ok.map((l) => ({ l, p: num(flags.find((f) => f.line === r.line && f.letter === l)!.price) }))
      if (priced.every((x) => x.p !== null)) lowest = priced.reduce((a, b) => (b.p! < a.p! ? b : a)).l
    }
    out.set(r.line, { ok, lowest })
  }
  return out
}

// ------------------------------------------------------------------ scores and totals

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100
const fmt = (n: number): string => n.toFixed(2)

export interface ScoreResult {
  /** The eligible (rankable) letters, in quote order. */
  eligible: string[]
  /** Letters not scored, with the reason. */
  notScored: Map<string, string>
  /** criterion -> letter -> score (2 decimals), for the eligible letters; missing when not scored. */
  scores: Map<string, Map<string, number>>
  /** Criteria left out of the totals, with the reason. */
  leftOut: Map<string, string>
  /** Weighted totals and ranks of the eligible letters (empty when no criterion could be scored). */
  totals: Map<string, { total: number; rank: number }>
  /** The working behind the tool's scores, one line each. */
  working: string[]
  /** "A (9.19)", "tie: A, B (8.50)" or a sentence why there is none. */
  leader: string
}

export function scoreQuotes(input: QuoteInput): ScoreResult {
  const basis = quoteBasis(input.quotes)
  const flags = lineFlags(input, basis)
  const eligible = basis.filter((b) => b.rankable === 'Y').map((b) => b.quote)
  const notScored = new Map(basis.filter((b) => b.rankable === 'N').map((b) => [b.quote, `not scored: ${b.basis_vs_first.replace(/^differs: /, '')} differ from quote ${basis[0].quote}`]))
  const scores = new Map<string, Map<string, number>>()
  const leftOut = new Map<string, string>()
  const working: string[] = []
  const okOf = (letter: string) => flags.filter((f) => f.letter === letter && f.flags === 'OK').map((f) => f.line)
  const quote = (l: string) => input.quotes.find((q) => q.letter === l)!

  for (const c of input.criteria) {
    const per = new Map<string, number>()
    const name = c.name.trim().toLowerCase()
    if (name === 'price') {
      const basket = input.rfq.map((r) => r.line).filter((line) => eligible.every((l) => okOf(l).includes(line)))
      if (!eligible.length || !basket.length) {
        leftOut.set(c.name, 'no RFQ line is offered like-for-like by every eligible quote')
      } else {
        const totals = new Map<string, number>()
        for (const l of eligible) {
          let t = 0
          for (const line of basket) {
            const qty = num(input.rfq.find((r) => r.line === line)!.qty)
            const price = num(quote(l).rows.get(line)!.unit_price)
            if (qty === null || price === null) throw new QuoteInputError(`${line} ${l}: qty or unit_price is not a number`)
            t += qty * price
          }
          totals.set(l, round2(t))
        }
        const low = Math.min(...totals.values())
        for (const [l, t] of totals) per.set(l, t === 0 ? 10 : round2((10 * low) / t))
        working.push(
          `price: over ${basket.join(', ')} (the lines every eligible quote offers like-for-like), qty x unit_price: ` +
            eligible.map((l) => `${l} ${fmt(totals.get(l)!)}`).join(', ') +
            `; score = 10 x lowest / own`,
        )
      }
    } else if (name === 'delivery_time') {
      const days = new Map(eligible.map((l) => [l, num(quote(l).lead_time_days)]))
      if (!eligible.length || [...days.values()].some((d) => d === null || d < 0)) {
        leftOut.set(c.name, 'a lead_time_days is missing or not a number')
      } else {
        const low = Math.min(...(days.values() as Iterable<number>))
        for (const [l, d] of days) per.set(l, d === 0 ? 10 : round2((10 * low) / d!))
        working.push(`delivery_time: lead_time_days ${eligible.map((l) => `${l} ${days.get(l)}`).join(', ')}; score = 10 x shortest / own`)
      }
    } else if (name === 'technical_compliance') {
      if (!eligible.length || !input.rfq.length) leftOut.set(c.name, 'no eligible quote or no RFQ line')
      else {
        for (const l of eligible) per.set(l, round2((10 * okOf(l).length) / input.rfq.length))
        working.push(
          `technical_compliance: RFQ lines offered like-for-like (flag OK) ${eligible.map((l) => `${l} ${okOf(l).length}/${input.rfq.length}`).join(', ')}; score = 10 x share`,
        )
      }
    } else {
      const missing = eligible.filter((l) => !input.engineerScores.get(l)?.has(c.name))
      for (const l of eligible) {
        const v = input.engineerScores.get(l)?.get(c.name)
        if (v !== undefined) per.set(l, v)
      }
      if (missing.length) leftOut.set(c.name, `no engineer score for ${missing.join(', ')} in ## SCORES`)
      else if (eligible.length) working.push(`${c.name}: the engineer's scores from ## SCORES`)
    }
    scores.set(c.name, per)
  }

  const overridden = input.criteria
    .map((c) => c.name)
    .filter((n) => TOOL_CRITERIA.includes(n.trim().toLowerCase() as (typeof TOOL_CRITERIA)[number]))
    .filter((n) => [...input.engineerScores.values()].some((m) => m.has(n)))
  if (overridden.length) working.push(`## SCORES rows for ${overridden.join(', ')} are not used: the tool scores these from the quotes`)

  const used = input.criteria.filter((c) => !leftOut.has(c.name) && c.weight > 0)
  const totals = new Map<string, { total: number; rank: number }>()
  if (used.length && eligible.length) {
    const ranked = rankBids(
      used,
      eligible.map((l) => ({ id: l, scores: Object.fromEntries(used.map((c) => [c.name, scores.get(c.name)!.get(l)!])) })),
    )
    for (const r of ranked) totals.set(r.id, { total: r.total, rank: r.rank })
  }
  if (leftOut.size) {
    const w = input.criteria.filter((c) => leftOut.has(c.name)).reduce((n, c) => n + c.weight, 0)
    working.push(`left out of the totals: ${[...leftOut.keys()].join(', ')} (weight ${w}); the other weights are rescaled`)
  }
  let leader = 'none: no quote could be scored'
  if (totals.size) {
    const top = [...totals].filter(([, t]) => t.rank === 1)
    leader = top.length === 1 ? `${top[0][0]} (${fmt(top[0][1].total)})` : `tie: ${top.map(([l]) => l).join(', ')} (${fmt(top[0][1].total)})`
  }
  return { eligible, notScored, scores, leftOut, totals, working, leader }
}

/** The `## Criteria and scores` section the tool writes in place of the agent's. */
export function scoresSection(input: QuoteInput, r: ScoreResult = scoreQuotes(input)): string {
  const letters = input.quotes.map((q) => q.letter)
  const cell = (criterion: string, l: string): string => {
    if (r.notScored.has(l)) return 'not scored'
    const v = r.scores.get(criterion)?.get(l)
    if (v === undefined) return 'no score given'
    return TOOL_CRITERIA.includes(criterion.trim().toLowerCase() as (typeof TOOL_CRITERIA)[number]) ? fmt(v) : String(v)
  }
  const row = (cells: string[]) => `| ${cells.join(' | ')} |`
  const rows = [
    row(['criterion', 'weight', ...letters]),
    `|${['criterion', 'weight', ...letters].map(() => '---').join('|')}|`,
    ...input.criteria.map((c) => row([`${c.name}${r.leftOut.has(c.name) ? ' (left out)' : ''}`, String(c.weight), ...letters.map((l) => cell(c.name, l))])),
    row(['total', '-', ...letters.map((l) => (r.totals.has(l) ? fmt(r.totals.get(l)!.total) : 'not scored'))]),
    row(['rank', '-', ...letters.map((l) => (r.totals.has(l) ? String(r.totals.get(l)!.rank) : '-'))]),
  ]
  const notes = [
    ...r.working.map((w) => `- ${w}`),
    ...[...r.leftOut].map(([c, why]) => `- ${c} left out: ${why}`),
    ...[...r.notScored].map(([l, why]) => `- ${l} ${why}: normalise its basis to compare it`),
    '- total = sum(score x weight) / sum(weight) over the criteria used, 0-10 scale',
  ]
  return ['## Criteria and scores', '', ...rows, '', 'Scores and totals computed by the tool:', ...notes].join('\n')
}
