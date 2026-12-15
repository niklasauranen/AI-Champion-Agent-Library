// The quote-comparison agent's result: the cell-by-cell check of the quote basis and the per-line comparison against the
// tool (src/lib/procurement/quoteCompare.ts), and the completion the tool makes after the run: its scores, totals and
// leader in place of the skill's `to compute (tool)` / `pending tool totals`, and the line checks (the agent's working)
// moved out of the result. Shared by the CLI (scripts/quote-compare.ts) and the app's post-run check. No I/O.
import {
  QuoteInputError,
  lineFlags,
  lowestComparable,
  parseQuoteInput,
  quoteBasis,
  scoreQuotes,
  scoresSection,
  type QuoteInput,
} from './quoteCompare'
import { pipeTable, replaceSection, sectionLines, tableRecords, takeSection } from '../resultSections'

export class QuoteResultError extends Error {}

const BASIS_COLS = ['quote', 'supplier', 'currency', 'vat', 'delivery_terms', 'lead_time_days', 'basis_vs_first', 'rankable'] as const

/** The tool's per-line comparison rows, keyed like the skill's table. */
export function perLineReference(input: QuoteInput): Record<string, string>[] {
  const flags = lineFlags(input)
  const low = lowestComparable(input, flags)
  return input.rfq.map((r) => {
    const row: Record<string, string> = { rfq_line: r.line, description: r.description, qty: r.qty, unit: r.unit }
    for (const q of input.quotes) {
      const f = flags.find((x) => x.line === r.line && x.letter === q.letter)!
      row[`${q.letter}_price`] = f.price
      row[`${q.letter}_flag`] = f.flags
    }
    row.lowest_comparable = low.get(r.line)!.lowest
    return row
  })
}

function compareTable(
  what: string,
  key: string,
  cols: readonly string[],
  expected: Record<string, string>[],
  text: string,
): string[] {
  const t = pipeTable(sectionLines(text, what))
  if (!t) return [`no \`## ${what}\` table in the result`]
  const absent = cols.filter((c) => !t.header.includes(c))
  if (absent.length) return [`${what}: the table lacks columns ${absent.join(', ')}`]
  const got = tableRecords(t)
  const out: string[] = []
  if (got.length !== expected.length) out.push(`${what}: ${got.length} rows, the tool has ${expected.length}`)
  const byKey = new Map(got.map((g) => [g[key], g]))
  expected.forEach((e, i) => {
    const g = byKey.get(e[key])
    if (!g) return void out.push(`${e[key]}: missing in ${what}`)
    if (got[i]?.[key] !== e[key]) out.push(`${e[key]}: out of input order in ${what}`)
    for (const c of cols) if (c !== key && g[c] !== e[c]) out.push(`${e[key]}: ${c} is "${g[c]}", the tool says "${e[c]}"`)
  })
  return out
}

/** Mismatches of the quote basis and the per-line comparison with the tool. */
export function checkQuoteResult(input: QuoteInput, result: string): string[] {
  const basis = quoteBasis(input.quotes).map((b) => ({ ...b }) as unknown as Record<string, string>)
  const perLine = perLineReference(input)
  const lineCols = Object.keys(perLine[0] ?? { rfq_line: '' })
  return [...compareTable('Quote basis', 'quote', BASIS_COLS, basis, result), ...compareTable('Per-line comparison', 'rfq_line', lineCols, perLine, result)]
}

export interface QuoteCompletion {
  /** The completed result. */
  text: string
  /** The line checks moved out of the result, or null when it had none. */
  working: string | null
  /** What the tool changed, for the note and the feed. */
  changes: string[]
}

const LEADER = /^(\s*[-*]?\s*Leader among eligible quotes:).*$/im

/** The result with the tool's scores, totals and leader, and without the line checks. Null when nothing applies. */
export function completeQuoteResult(input: QuoteInput, result: string): QuoteCompletion | null {
  const r = scoreQuotes(input)
  let text = result
  const changes: string[] = []
  const scored = replaceSection(text, 'Criteria and scores', scoresSection(input, r))
  if (scored !== null) {
    text = scored
    changes.push('the scores, totals and ranks in Criteria and scores')
  }
  if (LEADER.test(text)) {
    text = text.replace(LEADER, `$1 ${r.leader}${r.totals.size ? ', the highest weighted total, computed by the tool' : ''}`)
    changes.push('the leader in the draft recommendation')
  }
  const taken = takeSection(text, 'Line checks')
  if (taken) text = taken.text
  if (!changes.length && !taken) return null
  return { text, working: taken ? taken.section : null, changes }
}

/** The helper's own result: the basis, the per-line rows and the scores, as the CLI prints them. */
export function formatReference(input: QuoteInput): string {
  const basis = quoteBasis(input.quotes)
  const perLine = perLineReference(input)
  const lineCols = Object.keys(perLine[0] ?? {})
  return [
    '## Quote basis',
    BASIS_COLS.join(' | '),
    ...basis.map((b) => BASIS_COLS.map((c) => b[c]).join(' | ')),
    '',
    '## Per-line comparison',
    lineCols.join(' | '),
    ...perLine.map((row) => lineCols.map((c) => row[c]).join(' | ')),
    '',
    scoresSection(input),
  ].join('\n')
}

/** CLI and post-run check: code 0 match (or no result given), 1 mismatches listed after MISMATCHES (n), 2 bad input. */
export function runCli(inputText: string, resultText?: string): { code: number; out: string } {
  try {
    const input = parseQuoteInput(inputText)
    let out = formatReference(input)
    if (resultText === undefined) return { code: 0, out }
    const diffs = checkQuoteResult(input, resultText)
    out += diffs.length ? `\n\nMISMATCHES (${diffs.length})\n${diffs.join('\n')}` : '\n\nthe quote basis and the per-line comparison match the tool on every cell'
    return { code: diffs.length ? 1 : 0, out }
  } catch (e) {
    if (e instanceof QuoteInputError || e instanceof QuoteResultError) return { code: 2, out: `error: ${e.message}` }
    if (e instanceof Error && e.name === 'WeightedScoreError') return { code: 2, out: `error: ${e.message}` }
    throw e
  }
}
