// The spooling-and-cutting agent's result: the cell-by-cell check of the cut list, spool groups and cut groups against
// the tool (src/lib/spooling/cutPlan.ts), and the completion the tool makes after the run: the stock pieces per cut
// group and a cut plan in place of the skill's `to compute (tool)`, and the segment checks (the agent's working)
// moved out of the result. Shared by the CLI (scripts/spool-cut-plan.ts) and the app's post-run check. No I/O.
import {
  SegmentInputError,
  cutGroupsReference,
  cutListReference,
  cutPlan,
  cutPlanSection,
  fits,
  parseSegments,
  spoolGroupsReference,
  stockPiecesCell,
  type Segment,
} from './cutPlan'
import { insertAfterSection, pipeTable, replaceSection, sectionLines, tableRecords, takeSection } from '../resultSections'

function compareRecords(what: string, key: (r: Record<string, string>) => string, expected: Record<string, string>[], got: Record<string, string>[]): string[] {
  const out: string[] = []
  if (got.length !== expected.length) out.push(`${what}: ${got.length} rows, the tool has ${expected.length}`)
  const byKey = new Map(got.map((g) => [key(g), g]))
  expected.forEach((e, i) => {
    const k = key(e)
    const g = byKey.get(k)
    if (!g) return void out.push(`${k}: missing in ${what}`)
    if (!got[i] || key(got[i]) !== k) out.push(`${k}: out of input order in ${what}`)
    for (const c of Object.keys(e)) if (g[c] !== e[c]) out.push(`${k}: ${c} is "${g[c] ?? ''}" in ${what}, the tool says "${e[c]}"`)
  })
  return out
}

function compareTable(what: string, key: (r: Record<string, string>) => string, expected: Record<string, string>[], text: string): string[] {
  const t = pipeTable(sectionLines(text, what))
  if (!t) return [`no \`## ${what}\` table in the result`]
  const absent = Object.keys(expected[0] ?? {}).filter((c) => !t.header.includes(c))
  if (absent.length) return [`${what}: the table lacks columns ${absent.join(', ')}`]
  return compareRecords(what, key, expected, tableRecords(t))
}

/** Mismatches of the cut list, spool groups and cut groups with the tool. A cut group is keyed by its dn|material pair. */
export function checkCutResult(segs: Segment[], result: string): string[] {
  return [
    ...compareTable('Cut list', (r) => r.seg_id, cutListReference(segs), result),
    ...compareTable('Spool groups', (r) => r.spool_id, spoolGroupsReference(segs), result),
    ...compareTable('Cut groups', (r) => `${r.dn}|${r.material}`, cutGroupsReference(segs), result),
  ]
}

export interface CutCompletion {
  text: string
  /** The segment checks moved out of the result, or null when it had none. */
  working: string | null
  changes: string[]
}

const NESTING_LINE = /^(\s*[-*]?\s*)Stock pieces and cut nesting per group:.*$/im

/** The result with the tool's stock pieces and cut plan, and without the segment checks. Null when nothing applies. */
export function completeCutResult(segs: Segment[], result: string): CutCompletion | null {
  let text = result
  const changes: string[] = []
  const groups = pipeTable(sectionLines(text, 'Cut groups'))
  if (groups && groups.header.includes('stock_pieces')) {
    const plan = new Map(cutPlan(segs).map((p) => [`${p.dn}|${p.material}`, p]))
    const col = groups.header.indexOf('stock_pieces')
    const at = (h: string) => groups.header.indexOf(h)
    const rows = groups.rows.map((r) => {
      const p = plan.get(`${r[at('dn')]}|${r[at('material')]}`)
      return p ? r.map((c, i) => (i === col ? stockPiecesCell(p) : c)) : r
    })
    const table = [`| ${groups.header.join(' | ')} |`, `|${groups.header.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')
    const replaced = replaceSection(text, 'Cut groups', `## Cut groups\n\n${table}`)
    if (replaced !== null) {
      text = replaced
      changes.push('the stock pieces in Cut groups')
    }
  }
  // A segment longer than its stock: its `to compute (tool)` in the cut list says what the tool found instead.
  const long = new Set(segs.filter((s) => !fits(s)).map((s) => s.seg_id))
  const list = pipeTable(sectionLines(text, 'Cut list'))
  if (list && list.header.includes('cut_status') && list.header.includes('seg_id') && long.size) {
    const id = list.header.indexOf('seg_id')
    const st = list.header.indexOf('cut_status')
    const rows = list.rows.map((r) => (long.has(r[id]) && r[st] === 'to compute (tool)' ? r.map((c, i) => (i === st ? 'longer than stock, not packed' : c)) : r))
    const table = [`| ${list.header.join(' | ')} |`, `|${list.header.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')
    const replaced = replaceSection(text, 'Cut list', `## Cut list\n\n${table}`)
    if (replaced !== null) text = replaced
  }
  const withPlan = insertAfterSection(text, 'Cut groups', cutPlanSection(segs))
  if (withPlan !== null) {
    text = withPlan
    changes.push('the cut plan per stock piece (Cut plan (tool))')
  }
  if (NESTING_LINE.test(text)) {
    text = text.replace(NESTING_LINE, '$1Stock pieces and cut nesting per group: computed by the tool, see Cut plan (tool); check against the fabricator\'s practice')
  }
  text = text.replace(/^(\s*[-*]?\s*)(\S+): length exceeds stock; needs joint or longer stock; to compute \(tool\)\s*$/gim, (m, lead: string, id: string) =>
    long.has(id) ? `${lead}${id}: length exceeds stock; needs a joint or longer stock (engineer); not packed by the tool` : m,
  )
  const taken = takeSection(text, 'Segment checks')
  if (taken) text = taken.text
  if (!changes.length && !taken) return null
  return { text, working: taken ? taken.section : null, changes }
}

export function formatReference(segs: Segment[]): string {
  const table = (rows: Record<string, string>[]) => [Object.keys(rows[0] ?? {}).join(' | '), ...rows.map((r) => Object.values(r).join(' | '))]
  const groups = cutPlan(segs).map((p, i) => ({ ...cutGroupsReference(segs)[i], stock_pieces: stockPiecesCell(p) }))
  return [
    '## Cut list',
    ...table(cutListReference(segs)),
    '',
    '## Spool groups',
    ...table(spoolGroupsReference(segs)),
    '',
    '## Cut groups',
    ...table(groups),
    '',
    cutPlanSection(segs),
  ].join('\n')
}

/** CLI and post-run check: code 0 match (or no result given), 1 mismatches listed after MISMATCHES (n), 2 bad input. */
export function runCli(inputText: string, resultText?: string): { code: number; out: string } {
  try {
    const segs = parseSegments(inputText)
    let out = formatReference(segs)
    if (resultText === undefined) return { code: 0, out }
    const diffs = checkCutResult(segs, resultText)
    out += diffs.length ? `\n\nMISMATCHES (${diffs.length})\n${diffs.join('\n')}` : '\n\nthe cut list, spool groups and cut groups match the tool on every cell'
    return { code: diffs.length ? 1 : 0, out }
  } catch (e) {
    if (e instanceof SegmentInputError) return { code: 2, out: `error: ${e.message}` }
    throw e
  }
}
