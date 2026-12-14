// Row anchor and gap fill (docs/tryitout-post-run-check.md, "Rows the agent left out"). Pure, no I/O.
//
// An agent with a tool check copies or works out one row per input item; a model sometimes leaves a row out, most often
// the last one. Two remedies, both from the agent's tool, never from a model:
// - the anchor: the run instruction names every item id the result must cover, in input order (anchorSentence);
// - the fill: after the run, each item the result left out of a section gets the tool's own line for it, taken from the
//   tool's reference result and put where it belongs in input order (fillMissing). The caller keeps a fill only when the
//   tool check then passes on every cell, so a fill never hides a wrong row.

/** The ids a result must cover, in input order, and the tool's own result in the agent's format (its `## ` sections). */
export interface RowReference {
  ids: string[]
  reference: string
  /** What the items are, plural, for the anchor (default "items"). */
  kind?: string
}

/** An id the anchor may name in the run instruction: short, no spaces, no markup (ids come from the visitor's data). */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,39}$/
/** The most ids written out in full; a longer list is named by its first and last id. */
export const MAX_ANCHOR_IDS = 150

/** The anchor sentence of the run instruction, or null when there is nothing to anchor or an id is not safe to repeat. */
export function anchorSentence(ids: readonly string[], kind = 'items'): string | null {
  if (ids.length === 0 || !ids.every((id) => SAFE_ID.test(id))) return null
  const list = ids.length <= MAX_ANCHOR_IDS ? ids.join(', ') : `${ids[0]} to ${ids[ids.length - 1]}`
  const n = `${ids.length} ${kind}`
  return `The input has ${n}: ${list}. Every section of the result that lists the items must have every one of them, in this order; leave none out, also not the last one.`
}

interface Section {
  heading: string
  /** Index of the heading line in the document. */
  at: number
  /** Index after the section's last line (the next heading, or the end). */
  end: number
}

const HEADING = /^##(?!#)\s*(.+?)\s*$/
const key = (heading: string) => heading.trim().toLowerCase()

function sectionsOf(lines: string[]): Section[] {
  const out: Section[] = []
  lines.forEach((l, i) => {
    const m = HEADING.exec(l.trim())
    if (!m) return
    if (out.length) out[out.length - 1].end = i
    out.push({ heading: m[1], at: i, end: lines.length })
  })
  return out
}

const isTableLine = (l: string) => l.trim().startsWith('|')
const cellsOf = (l: string) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|\s*$/, '').split('|').map((c) => c.trim())
const isSeparator = (l: string) => isTableLine(l) && cellsOf(l).every((c) => /^:?-+:?$/.test(c))

/** The item a line belongs to: a table row's first cell, or a cell starting `<id>:`; a plain line's leading id. */
function idOf(line: string, ids: ReadonlySet<string>): string | null {
  const t = line.trim()
  if (t === '') return null
  if (isTableLine(t)) {
    if (isSeparator(t)) return null
    const cells = cellsOf(t)
    if (ids.has(cells[0])) return cells[0]
    for (const c of cells) {
      const m = /^([^\s:,]+):/.exec(c)
      if (m && ids.has(m[1])) return m[1]
    }
    return null
  }
  const m = /^[-*]?\s*([^\s,|:]+)/.exec(t)
  return m && ids.has(m[1]) ? m[1] : null
}

/** The table header of a section (its first table line that is not a separator), as column names. */
function headerOf(lines: string[]): string[] | null {
  const h = lines.find((l) => isTableLine(l) && !isSeparator(l))
  return h ? cellsOf(h) : null
}

export interface FillResult {
  text: string
  /** The items added, per section heading (as the result writes it), in input order. */
  added: { section: string; ids: string[] }[]
}

/**
 * The result with every item it left out of a section put back from the tool's reference, each in input order.
 * Only sections the result has are filled; items the result has are never touched. A table row is written in the
 * result's own column order (a column the tool does not know gets "-"). A section that only says "none" loses that
 * line when an item is added to it.
 */
export function fillMissing(result: string, ref: RowReference): FillResult {
  const ids = new Set(ref.ids)
  const order = new Map(ref.ids.map((id, i) => [id, i]))
  const refLines = ref.reference.replace(/\r\n?/g, '\n').split('\n')
  const refSections = new Map(sectionsOf(refLines).map((s) => [key(s.heading), refLines.slice(s.at + 1, s.end)]))
  let lines = result.replace(/\r\n?/g, '\n').split('\n')
  const added: FillResult['added'] = []

  for (const sec of sectionsOf(lines)) {
    const own = refSections.get(key(sec.heading))
    if (!own) continue
    // Re-locate the section: earlier insertions moved it.
    const now = sectionsOf(lines).find((s) => key(s.heading) === key(sec.heading) && s.at >= sec.at)
    if (!now) continue
    const body = lines.slice(now.at + 1, now.end)
    const have = new Set(body.map((l) => idOf(l, ids)).filter((x): x is string => x !== null))
    const wanted = own.map((l) => [idOf(l, ids), l] as const).filter((p): p is readonly [string, string] => p[0] !== null)
    const missing = wanted.filter(([id]) => !have.has(id))
    if (!missing.length) continue

    const refHeader = headerOf(own)
    const header = headerOf(body)
    const render = (line: string): string => {
      if (!isTableLine(line) || !refHeader || !header) return line
      const cells = cellsOf(line)
      const byCol = new Map(refHeader.map((c, i) => [c.toLowerCase(), cells[i] ?? '']))
      return `| ${header.map((c) => byCol.get(c.toLowerCase()) ?? '-').join(' | ')} |`
    }
    const out = [...body]
    for (const [id, line] of missing) {
      const rank = order.get(id)!
      // After the last line of the nearest earlier item the result has; else before its first item line; else after the
      // table header (and separator) or at the start of the section.
      let pos = -1
      for (let i = 0; i < out.length; i++) {
        const other = idOf(out[i], ids)
        if (other !== null && order.get(other)! < rank) pos = i + 1
      }
      if (pos < 0) {
        const first = out.findIndex((l) => idOf(l, ids) !== null)
        if (first >= 0) pos = first
        else {
          const sep = out.findIndex(isSeparator)
          const head = out.findIndex((l) => isTableLine(l) && !isSeparator(l))
          pos = sep >= 0 ? sep + 1 : head >= 0 ? head + 1 : out.findIndex((l) => l.trim() !== '') >= 0 ? out.findIndex((l) => l.trim() !== '') : 0
        }
      }
      out.splice(pos, 0, render(line))
    }
    const cleaned = out.filter((l) => l.trim().toLowerCase() !== 'none')
    lines = [...lines.slice(0, now.at + 1), ...cleaned, ...lines.slice(now.end)]
    added.push({ section: sec.heading, ids: missing.map(([id]) => id) })
  }
  return { text: lines.join('\n'), added }
}

/** The ids added anywhere, once each, in input order. */
export function addedIds(fill: FillResult, ref: RowReference): string[] {
  const all = new Set(fill.added.flatMap((a) => a.ids))
  return ref.ids.filter((id) => all.has(id))
}

/** The note put at the top of a completed result. */
export function fillNote(ids: readonly string[], agentFile: string): string {
  const rows = ids.length === 1 ? `item ${ids[0]}` : `items ${ids.join(', ')}`
  return `Completed by the tool: the agent left out ${rows}. The tool added ${ids.length === 1 ? 'its lines' : 'their lines'} with its own values, and the tool check passes on every cell. The agent's output as it wrote it is ${agentFile}.`
}
