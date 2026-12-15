// Format check of a Try It Out upload (docs/tryitout-example.md, "Upload preview"), run in the browser as soon as a
// file is attached. It reads the file the way the input view does (src/lib/resultMarkdown.ts, input mode) and reports:
// - errors: an empty or non-text file, a file over the upload cap, a row whose number of values differs from its
//   header, and, against the agent's example input, a missing `## SECTION` or missing header columns;
// - notes: a section or columns the example does not have, a header with no rows under it.
// The check never blocks a run: the agent may still cope. Pure and client-safe.
import { splitCsvLine, splitPipeRow } from './resultMarkdown'

/** The jobs API upload cap (src/routes/api/tryitout/jobs/+server.ts). */
export const UPLOAD_LIMIT_BYTES = 200 * 1024

export type IssueLevel = 'error' | 'note'
export interface InputIssue {
  level: IssueLevel
  /** 1-based line of the upload the issue is on; null for the whole file. */
  line: number | null
  message: string
}

export interface LayoutTable {
  header: string[]
  headerLine: number
  rows: { line: number; cells: string[] }[]
}
export interface LayoutSection {
  /** The `## SECTION` heading text; null for the part before the first heading. */
  name: string | null
  line: number | null
  tables: LayoutTable[]
}

const NOTE = /^#(\s|$)/
const HEADING = /^#{1,6}\s+(.*?)\s*#*\s*$/
const SEPARATOR_CELL = /^:?-{1,}:?$/
const FIELD = /^([A-Za-z_][A-Za-z0-9_]{0,40})\s*(?::\s|=)\s*(.*)$/
const NUMBERED = /^[A-Za-z_][A-Za-z0-9_]*:\d+:/
// As resultMarkdown's input mode: a CSV line has a comma, a bar line has ` | `; neither starts with `#` or `|`.
const isCsvLine = (l: string): boolean => l.includes(',') && !l.trim().startsWith('#') && !l.trim().startsWith('|')
const isBarLine = (l: string): boolean => / \| /.test(l) && !l.trim().startsWith('|') && !l.trim().startsWith('#')

/** The sections and tables of an input, with their line numbers, grouped as the input view groups them. */
export function inputLayout(text: string): LayoutSection[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const sections: LayoutSection[] = [{ name: null, line: null, tables: [] }]
  const current = () => sections[sections.length - 1]
  const table = (start: number, end: number, split: (l: string) => string[]) => {
    const rows = []
    for (let j = start; j < end; j++) {
      const cells = split(lines[j])
      if (!cells.every((c) => SEPARATOR_CELL.test(c))) rows.push({ line: j + 1, cells })
    }
    if (rows.length) current().tables.push({ header: rows[0].cells, headerLine: rows[0].line, rows: rows.slice(1) })
  }
  const run = (from: number, test: (l: string) => boolean): number => {
    let j = from
    while (j < lines.length && test(lines[j])) j++
    return j
  }

  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const t = line.trim()
    if (t === '' || NOTE.test(t)) {
      i++
      continue
    }
    const h = HEADING.exec(t)
    if (h) {
      sections.push({ name: h[1], line: i + 1, tables: [] })
      i++
      continue
    }
    if (t.startsWith('|')) {
      const end = run(i, (l) => l.trim().startsWith('|'))
      table(i, end, (l) => splitPipeRow(l))
      i = end
      continue
    }
    const next = lines[i + 1] ?? ''
    if (isBarLine(line) && isBarLine(next)) {
      const end = run(i, isBarLine)
      table(i, end, (l) => splitPipeRow(l, false))
      i = end
      continue
    }
    if (isCsvLine(line) && isCsvLine(next)) {
      const end = run(i, isCsvLine)
      table(i, end, splitCsvLine)
      i = end
      continue
    }
    // A header with no rows under it (e.g. an unfilled template); settings and numbered lines are not headers.
    if ((isCsvLine(line) || isBarLine(line)) && !FIELD.test(t) && !NUMBERED.test(t)) {
      table(i, i + 1, isCsvLine(line) ? splitCsvLine : (l) => splitPipeRow(l, false))
    }
    i++
  }
  return sections
}

/**
 * The kind of a section, for matching an upload's sections with the example's: case, a `(...)` note and a trailing
 * one-letter or numeric id are ignored, so `## QUOTE D` matches the example's `## QUOTE A` and
 * `## EPD excerpt` matches `## EPD EXCERPT (SYNTHETIC)`.
 */
export function sectionKind(name: string): string {
  return name
    .toUpperCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/\s+([A-Z]|\d+)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const col = (c: string) => c.trim().toLowerCase()
const list = (cols: string[]) => cols.join(', ')
const heading = (s: LayoutSection) => (s.name === null ? 'the start of the file' : `## ${s.name}`)

/**
 * Reads an attached file in the browser and checks it: `text` is null when there is nothing to show as tables (over
 * the upload cap, which is not read, empty, or not a text file).
 */
export async function readUpload(f: File, example: string | null, optionalSections?: string[]): Promise<{ text: string | null; issues: InputIssue[] }> {
  const tooLarge = sizeIssue(f.size)
  if (tooLarge) return { text: null, issues: [tooLarge] }
  const text = await f.text()
  const issues = checkInputFormat(text, example, f.size, optionalSections)
  return { text: text.trim() !== '' && !looksBinary(text) ? text : null, issues }
}

/** The upload-cap error for a file of `size` bytes, or null when it fits (the panel does not read a larger file). */
export function sizeIssue(size: number): InputIssue | null {
  if (size <= UPLOAD_LIMIT_BYTES) return null
  return { level: 'error', line: null, message: `The file is ${Math.ceil(size / 1024)} KB; the upload limit is ${UPLOAD_LIMIT_BYTES / 1024} KB, so the run will be refused.` }
}

/** True for a file read as text that is not text (an Excel or PDF file, say): it has no tables to show. */
export function looksBinary(text: string): boolean {
  if (text.includes('\u0000')) return true
  const bad = (text.match(/�/g) ?? []).length
  return bad > 0 && bad >= Math.max(1, text.length / 200)
}

/**
 * Checks an upload. `example` is the agent's example input (null when it has none: then only the file itself is
 * checked); `size` is the file's size in bytes; `optionalSections` are the example's sections an upload may leave out
 * (example.yaml `optional_sections`).
 */
export function checkInputFormat(text: string, example: string | null, size = new Blob([text]).size, optionalSections: string[] = []): InputIssue[] {
  const issues: InputIssue[] = []
  const tooLarge = sizeIssue(size)
  if (tooLarge) issues.push(tooLarge)
  if (looksBinary(text)) {
    issues.push({ level: 'error', line: null, message: 'This is not a plain text file (for example an Excel or PDF file). Save it as .txt or .csv.' })
    return issues
  }
  if (text.trim() === '') {
    issues.push({ level: 'error', line: null, message: 'The file is empty.' })
    return issues
  }

  const layout = inputLayout(text)
  for (const s of layout) {
    for (const t of s.tables) {
      for (const r of t.rows) {
        if (r.cells.length !== t.header.length) {
          issues.push({
            level: 'error',
            line: r.line,
            message: `${r.cells.length} ${r.cells.length === 1 ? 'value' : 'values'}; the header on line ${t.headerLine} has ${t.header.length} columns.`,
          })
        }
      }
    }
  }

  if (example !== null) compareWithExample(layout, inputLayout(example), new Set(optionalSections.map(sectionKind)), issues)
  return issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0))
}

function compareWithExample(upload: LayoutSection[], example: LayoutSection[], optional: Set<string>, issues: InputIssue[]) {
  const named = (ls: LayoutSection[]) => ls.filter((s) => s.name !== null)
  // The example's sections by kind (the first of each kind is the reference: its quotes A, B, C share one layout).
  const reference = new Map<string, LayoutSection>()
  for (const s of named(example)) if (!reference.has(sectionKind(s.name!))) reference.set(sectionKind(s.name!), s)

  for (const [kind, ref] of reference) {
    if (!optional.has(kind) && !named(upload).some((s) => sectionKind(s.name!) === kind)) {
      issues.push({ level: 'error', line: null, message: `Section ## ${ref.name} is missing (the example has it).` })
    }
  }
  for (const s of named(upload)) {
    const ref = reference.get(sectionKind(s.name!))
    if (ref) compareTables(s, ref, issues)
    else if (reference.size > 0) issues.push({ level: 'note', line: s.line, message: `Section ## ${s.name} is not in the example; the agent may not use it.` })
  }

  // The part before the first heading: an example without headings is one table at the start of the file.
  const exampleStart = example[0]
  if (exampleStart.tables.length > 0) {
    const uploadStart = upload[0].tables.length > 0 ? upload[0] : (upload.find((s) => s.tables.length > 0) ?? upload[0])
    compareTables(uploadStart, exampleStart, issues)
  }
}

function compareTables(s: LayoutSection, ref: LayoutSection, issues: InputIssue[]) {
  ref.tables.forEach((want, j) => {
    const got = s.tables[j]
    if (!got) {
      issues.push({
        level: 'error',
        line: s.line,
        message: `${heading(s)}: no table with the columns ${list(want.header)} (the example has one).`,
      })
      return
    }
    const have = new Set(got.header.map(col))
    const wanted = new Set(want.header.map(col))
    const missing = want.header.filter((c) => !have.has(col(c)))
    const extra = got.header.filter((c) => !wanted.has(col(c)))
    if (missing.length) {
      issues.push({ level: 'error', line: got.headerLine, message: `Header is missing ${missing.length === 1 ? 'the column' : 'the columns'} ${list(missing)} (the example has ${list(want.header)}).` })
    }
    if (extra.length) {
      issues.push({ level: 'note', line: got.headerLine, message: `${extra.length === 1 ? 'Column' : 'Columns'} ${list(extra)} ${extra.length === 1 ? 'is' : 'are'} not in the example; the agent may not use ${extra.length === 1 ? 'it' : 'them'}.` })
    }
    if (got.rows.length === 0) issues.push({ level: 'note', line: got.headerLine, message: 'No rows under this header.' })
  })
}
