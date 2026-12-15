// src/lib/server/tryitout/rowReference.ts
// Server-only module — SvelteKit enforces that src/lib/server/ cannot be imported client-side.
//
// Per agent with a tool check: the item ids its result must cover (for the anchor in the run instruction) and the tool's
// own lines for them in the agent's result format (for the gap fill after the run). See src/lib/rowFill.ts and
// docs/tryitout-post-run-check.md, "Rows the agent left out". Built from the same helper functions as the checks, so a
// filled line is the tool's answer; the post-run check keeps a fill only when the check then passes on every cell.

import { anchorSentence, type RowReference } from '$lib/rowFill'
import { parseRegister, RESULT_COLS as WARRANTY_COLS } from '$lib/warranty/resultCheck'
import { enrichWarranties } from '$lib/warranty/warrantyStatus'
import { parseItems, RESULT_COLS as LEAD_TIME_COLS } from '$lib/procurement/resultCheck'
import { enrichItems } from '$lib/procurement/leadTime'
import { parseLines, RESULT_COLS as DELIVERY_COLS } from '$lib/delivery/resultCheck'
import { enrichLines } from '$lib/delivery/deliveryCheck'
import { parseInput as parseBms, RESULT_COLS as BMS_COLS } from '$lib/bms/resultCheck'
import { bindPoints } from '$lib/bms/pointStatus'
import { parseInput as parseCarbon, expectedRows as carbonRows, RESULT_COLS as CARBON_COLS } from '$lib/carbon/resultCheck'
import { parseInputCsv, RESULT_COLS as QTO_COLS } from '$lib/qto/resultCheck'
import { normaliseRows } from '$lib/qto/groupTotals'
import { referenceResult as engineReference } from '$lib/checks/engine'
import { CUT_SHEET_SPEC, cutSheetRecords } from '$lib/checks/cutSheet'
import { D2_SPEC, d2Records } from '$lib/checks/d2'
import { parseSourcingInput, referenceResult as sourcingReference } from '$lib/sourcing/mbomCheck'
import { classRows, parseUpload, reviewItems, RESULT_COLS as EBOM_COLS } from '$lib/ebom/ebomJoin'
import { ruleLines } from '$lib/rules/ruleCheck'
import { parseQuoteInput } from '$lib/procurement/quoteCompare'
import { perLineReference } from '$lib/procurement/quoteResult'
import { CUT_LIST_COLS, SPOOL_BATCH, cutListReference, parseSegments } from '$lib/spooling/cutPlan'

/** input = the upload, or the task text when there is none; task = the task text. Throws when the input cannot be read. */
type Provider = (input: string, task: string) => RowReference

const mdTable = (cols: readonly string[], rows: string[][]): string =>
  [`| ${cols.join(' | ')} |`, `|${cols.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')

/** One table section from rows keyed by column; the first column is the item id. */
function tableReference(section: string, cols: readonly string[], rows: Record<string, string>[]): RowReference {
  return {
    ids: rows.map((r) => r[cols[0]]),
    reference: `## ${section}\n${mdTable(cols, rows.map((r) => cols.map((c) => r[c] ?? '-')))}\n`,
  }
}

const str = (o: object): Record<string, string> => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null || v === undefined ? '-' : String(v)]))

export const ROW_REFERENCES: ReadonlyMap<string, Provider> = new Map<string, Provider>([
  [
    'warranty-register-check',
    (input) => {
      const { asOf, items } = parseRegister(input)
      return tableReference('Warranty register check', WARRANTY_COLS, enrichWarranties(items, asOf).map(str))
    },
  ],
  [
    'procurement-lead-time-check',
    (input) => {
      const { asOf, items } = parseItems(input)
      return tableReference('Lead time check', LEAD_TIME_COLS, enrichItems(items, asOf).map((e) => ({ ...str(e), class: e.status_class })))
    },
  ],
  [
    'material-delivery-check',
    (input) => {
      const { asOf, items } = parseLines(input)
      return tableReference('Delivery check', DELIVERY_COLS, enrichLines(items, asOf).map(str))
    },
  ],
  [
    'bms-digital-twin',
    (input) => {
      const { points, assets, hints } = parseBms(input)
      const rows = bindPoints(points, assets, hints).map((e) => ({
        ...str(e),
        unit: e.unit || '-',
        reading: e.reading || '-',
        status: 'to compute (tool)',
        note: '-',
      }))
      return tableReference('Point mapping', BMS_COLS, rows)
    },
  ],
  [
    'carbon-epd-enrichment',
    (input) => {
      const { ref, products, epds } = parseCarbon(input)
      return tableReference('Per-product rows', CARBON_COLS, carbonRows(products, epds, ref))
    },
  ],
  ['qto-normalization', (input) => tableReference('Normalised rows', QTO_COLS, normaliseRows(parseInputCsv(input)).map(str))],
  [
    'cut-sheet-qa',
    (input) => {
      const records = cutSheetRecords(input)
      return { ids: records.map((r) => r.id), reference: engineReference(CUT_SHEET_SPEC, records) }
    },
  ],
  [
    'd2-code-validation',
    (input) => {
      const records = d2Records(input)
      return { ids: records.map((r) => r.id), reference: engineReference(D2_SPEC, records) }
    },
  ],
  [
    'product-sourcing-mbom',
    (input) => {
      const parsed = parseSourcingInput(input)
      return { ids: parsed.lines.map((l) => l.line_id), reference: sourcingReference(parsed) }
    },
  ],
  [
    'ifc-ebom-compiler',
    (input) => {
      const rows = classRows(parseUpload(input))
      const review = reviewItems(rows)
      return {
        ids: rows.map((r) => r.token),
        reference: [
          '## E-BOM class rows',
          mdTable(EBOM_COLS, rows.map((r) => EBOM_COLS.map((c) => String(r[c])))),
          '',
          '## Review items',
          review.length ? mdTable(['where', 'members', 'kind', 'what'], review.map((i) => [i.where, i.members, i.kind, i.what])) : 'none',
          '',
        ].join('\n'),
      }
    },
  ],
  [
    'quote-comparison',
    (input) => {
      const rows = perLineReference(parseQuoteInput(input))
      return { ...tableReference('Per-line comparison', Object.keys(rows[0] ?? { rfq_line: '' }), rows), kind: 'RFQ lines' }
    },
  ],
  [
    'spooling-and-cutting',
    (input) => {
      const segs = parseSegments(input)
      // The skill does at most SPOOL_BATCH segments per run and says the rest must be batched: no anchor that asks for all.
      if (segs.length > SPOOL_BATCH) return { ids: [], reference: '' }
      return { ...tableReference('Cut list', CUT_LIST_COLS, cutListReference(segs)), kind: 'segments' }
    },
  ],
  // The sentence outcomes are partly the agent's judgement (docs/ddc-alignment/scope-rule-drafter.md), so the tool has
  // no line of its own to fill in: the anchor only.
  ['scope-rule-drafter', (_input, task) => ({ ids: ruleLines(task).map((s) => s.id), reference: '', kind: 'note sentences (S-1 is the first)' })],
])

/** The slug's row reference, or null when it has none or its input cannot be read. Never throws. */
export function rowReferenceFor(slug: string, input: string, task: string): RowReference | null {
  const p = ROW_REFERENCES.get(slug)
  if (!p) return null
  try {
    const r = p(input, task)
    return r.ids.length ? r : null
  } catch {
    return null
  }
}

/** The feed line when a run instruction carries the anchor. */
export const ANCHOR_EVENT = 'tool step: the run instruction names every item the result must cover, in input order'

/** The anchor sentence for the run instruction (src/lib/rowFill.ts), or null. Never throws. */
export function anchorFor(slug: string, input: string, task: string): string | null {
  const r = rowReferenceFor(slug, input, task)
  return r ? anchorSentence(r.ids, r.kind) : null
}
