// The `## ` sections of an agent's result text, for the tools that check and complete it (src/lib/procurement/quoteResult.ts,
// src/lib/spooling/cutResult.ts). Pure, no I/O. Line endings are kept as the agent wrote them.

export interface Section {
  /** The heading text after `## `, trimmed. */
  heading: string
  /** Index of the heading line. */
  start: number
  /** Index after the last line of the section (the next `## ` or `# ` heading, or the end). */
  end: number
}

const eol = (text: string) => (text.includes('\r\n') ? '\r\n' : '\n')
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function sectionsOf(lines: string[]): Section[] {
  const out: Section[] = []
  lines.forEach((l, i) => {
    const h = /^##\s+(.+?)\s*$/.exec(l.trim())
    if (h && !l.trim().startsWith('###')) {
      if (out.length) out[out.length - 1].end = i
      out.push({ heading: h[1], start: i, end: lines.length })
    } else if (/^#\s/.test(l.trim()) && out.length && out[out.length - 1].end === lines.length) out[out.length - 1].end = i
  })
  return out
}

/** The lines of the section (without its heading), or null when the text has no such section. */
export function sectionLines(text: string, heading: string): string[] | null {
  const lines = text.split(/\r?\n/)
  const s = sectionsOf(lines).find((x) => same(x.heading, heading))
  return s ? lines.slice(s.start + 1, s.end) : null
}

/** The text with the section (heading included) replaced by `replacement`, or null when there is no such section. */
export function replaceSection(text: string, heading: string, replacement: string): string | null {
  const nl = eol(text)
  const lines = text.split(/\r?\n/)
  const s = sectionsOf(lines).find((x) => same(x.heading, heading))
  if (!s) return null
  const tail = lines.slice(s.end)
  return [...lines.slice(0, s.start), ...replacement.replace(/\r?\n$/, '').split(/\r?\n/), ...(tail.length ? [''] : []), ...tail].join(nl).replace(/(\r?\n){3,}/g, nl + nl)
}

/** The text without the section, and the section itself (heading included); null when there is no such section. */
export function takeSection(text: string, heading: string): { text: string; section: string } | null {
  const nl = eol(text)
  const lines = text.split(/\r?\n/)
  const s = sectionsOf(lines).find((x) => same(x.heading, heading))
  if (!s) return null
  const section = lines.slice(s.start, s.end).join(nl).trimEnd()
  const rest = [...lines.slice(0, s.start), ...lines.slice(s.end)].join(nl).replace(/(\r?\n){3,}/g, nl + nl)
  return { text: rest, section }
}

/** The text with `insert` placed after the section (or null when there is no such section). */
export function insertAfterSection(text: string, heading: string, insert: string): string | null {
  const nl = eol(text)
  const lines = text.split(/\r?\n/)
  const s = sectionsOf(lines).find((x) => same(x.heading, heading))
  if (!s) return null
  let end = s.end
  while (end > s.start + 1 && lines[end - 1].trim() === '') end--
  return [...lines.slice(0, end), '', ...insert.split(/\r?\n/), '', ...lines.slice(end)].join(nl).replace(/(\r?\n){3,}/g, nl + nl)
}

/** A pipe table in the section lines: header and rows as cell arrays (outer pipes optional, separator rows skipped). */
export function pipeTable(lines: string[] | null): { header: string[]; rows: string[][] } | null {
  if (!lines) return null
  const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
  const table = lines.filter((l) => l.includes('|') && !l.trim().startsWith('```'))
  const body = table.filter((l) => !cells(l).every((c) => /^:?-+:?$/.test(c)))
  if (!body.length) return null
  return { header: cells(body[0]), rows: body.slice(1).map(cells) }
}

/** The rows of a pipe table as records keyed by the header. */
export function tableRecords(t: { header: string[]; rows: string[][] }): Record<string, string>[] {
  return t.rows.map((r) => Object.fromEntries(t.header.map((h, i) => [h, r[i] ?? ''])))
}
