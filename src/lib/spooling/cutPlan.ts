// The spooling-and-cutting agent's tool (own code, no I/O): reads the ## SEGMENTS list, builds the skill's cut list,
// spool groups and cut groups (data/tryitout-prompts/spooling-and-cutting/SKILL.md), and packs each cut group
// (dn + material) into stock lengths: longest segment first, each into the first stock piece it still fits, else a new
// piece (first-fit decreasing). No saw-cut allowance. A segment longer than its stock is not packed: it needs a joint or
// longer stock, which the engineer decides. remainder_mm is copied and never used. When the segments of one group give
// different stock lengths, each stock length is packed on its own.

export class SegmentInputError extends Error {}

export const SEGMENT_COLS = ['seg_id', 'spool_id', 'dn', 'material', 'length_mm', 'stock_mm', 'remainder_mm'] as const

export interface Segment {
  seg_id: string
  spool_id: string
  dn: string
  material: string
  length_mm: string
  stock_mm: string
  remainder_mm: string
  length: number
  stock: number
}

export function parseSegments(text: string): Segment[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim())
  const at = lines.findIndex((l) => /^##\s*SEGMENTS\s*$/i.test(l))
  const body = (at >= 0 ? lines.slice(at + 1) : lines).filter((l) => l !== '' && !l.startsWith('#'))
  const end = body.findIndex((l) => l.startsWith('##'))
  const rows = end >= 0 ? body.slice(0, end) : body
  if (rows.length < 2) throw new SegmentInputError('no ## SEGMENTS header and rows found')
  const head = rows[0].split(',').map((s) => s.trim())
  const idx = SEGMENT_COLS.map((c) => head.indexOf(c))
  const absent = SEGMENT_COLS.filter((_, i) => idx[i] < 0)
  if (absent.length) throw new SegmentInputError(`header lacks columns: ${absent.join(', ')}`)
  return rows.slice(1).map((r, n) => {
    const c = r.split(',').map((s) => s.trim())
    const o = Object.fromEntries(SEGMENT_COLS.map((k, i) => [k, c[idx[i]] ?? ''])) as Record<(typeof SEGMENT_COLS)[number], string>
    const length = Number(o.length_mm)
    const stock = Number(o.stock_mm)
    if (!/^\d+(\.\d+)?$/.test(o.length_mm) || !(length > 0)) throw new SegmentInputError(`row ${n + 1} (${o.seg_id}): length_mm is not a positive number`)
    if (!/^\d+(\.\d+)?$/.test(o.stock_mm) || !(stock > 0)) throw new SegmentInputError(`row ${n + 1} (${o.seg_id}): stock_mm is not a positive number`)
    return { ...o, length, stock }
  })
}

export const fits = (s: Segment) => s.length <= s.stock

/** The skill does about this many segments per run and asks for the rest to be batched (SKILL.md, Hard constraints). */
export const SPOOL_BATCH = 6

export const CUT_LIST_COLS = ['seg_id', 'spool_id', 'dn', 'material', 'length_mm', 'stock_mm', 'remainder_mm', 'cut_status'] as const
export const cutStatus = (s: Segment) => (fits(s) ? 'cut-list' : 'to compute (tool)')

/** The skill's cut list rows. */
export function cutListReference(segs: Segment[]): Record<string, string>[] {
  return segs.map((s) => ({
    seg_id: s.seg_id,
    spool_id: s.spool_id,
    dn: s.dn,
    material: s.material,
    length_mm: s.length_mm,
    stock_mm: s.stock_mm,
    remainder_mm: s.remainder_mm === '' ? '-' : s.remainder_mm,
    cut_status: cutStatus(s),
  }))
}

function inOrder<K>(segs: Segment[], key: (s: Segment) => K): Map<K, Segment[]> {
  const m = new Map<K, Segment[]>()
  for (const s of segs) {
    const k = key(s)
    if (!m.has(k)) m.set(k, [])
    m.get(k)!.push(s)
  }
  return m
}

export function spoolGroupsReference(segs: Segment[]): Record<string, string>[] {
  return [...inOrder(segs, (s) => s.spool_id)].map(([spool, g]) => ({ spool_id: spool, segments: g.map((s) => s.seg_id).join(', ') }))
}

export interface StockPiece {
  stock: number
  segments: Segment[]
  used: number
  offcut: number
}

export interface CutGroupPlan {
  dn: string
  material: string
  segments: Segment[]
  pieces: StockPiece[]
  /** Segments longer than their stock: not packed. */
  notPacked: Segment[]
}

const fmtMm = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/** First-fit decreasing per group and stock length. */
export function cutPlan(segs: Segment[]): CutGroupPlan[] {
  return [...inOrder(segs, (s) => `${s.dn}|${s.material}`)].map(([, g]) => {
    const pieces: StockPiece[] = []
    const packable = g.filter(fits)
    for (const [stock, ofStock] of inOrder(packable, (s) => s.stock)) {
      const mine: StockPiece[] = []
      const order = ofStock.map((s, i) => ({ s, i })).sort((a, b) => b.s.length - a.s.length || a.i - b.i)
      for (const { s } of order) {
        const piece = mine.find((p) => stock - p.used >= s.length)
        if (piece) {
          piece.segments.push(s)
          piece.used += s.length
        } else mine.push({ stock, segments: [s], used: s.length, offcut: 0 })
      }
      for (const p of mine) p.offcut = p.stock - p.used
      pieces.push(...mine)
    }
    return { dn: g[0].dn, material: g[0].material, segments: g, pieces, notPacked: g.filter((s) => !fits(s)) }
  })
}

/** The stock_pieces cell of a cut group: "1", "2 x 5000, 1 x 6000", plus the segments not packed. */
export function stockPiecesCell(p: CutGroupPlan): string {
  const byStock = new Map<number, number>()
  for (const piece of p.pieces) byStock.set(piece.stock, (byStock.get(piece.stock) ?? 0) + 1)
  const count = byStock.size <= 1 ? String(p.pieces.length) : [...byStock].map(([stock, n]) => `${n} x ${fmtMm(stock)}`).join(', ')
  return p.notPacked.length ? `${count} (${p.notPacked.map((s) => s.seg_id).join(', ')} not packed)` : count
}

export function cutGroupsReference(segs: Segment[]): Record<string, string>[] {
  return cutPlan(segs).map((p) => ({
    dn: p.dn,
    material: p.material,
    segments: p.segments.map((s) => s.seg_id).join(', '),
    lengths_mm: p.segments.map((s) => s.length_mm).join(', '),
  }))
}

/** The `## Cut plan (tool)` section: one row per stock piece, then the segments that were not packed. */
export function cutPlanSection(segs: Segment[]): string {
  const plan = cutPlan(segs)
  const cols = ['dn', 'material', 'stock_piece', 'stock_mm', 'segments', 'lengths_mm', 'used_mm', 'offcut_mm']
  const rows = [`| ${cols.join(' | ')} |`, `|${cols.map(() => '---').join('|')}|`]
  for (const p of plan) {
    p.pieces.forEach((piece, i) => {
      const cells = [p.dn, p.material, String(i + 1), fmtMm(piece.stock), piece.segments.map((s) => s.seg_id).join(', '), piece.segments.map((s) => s.length_mm).join(', '), fmtMm(piece.used), fmtMm(piece.offcut)]
      rows.push(`| ${cells.join(' | ')} |`)
    })
  }
  const notPacked = plan.flatMap((p) => p.notPacked)
  const lines = [
    '## Cut plan (tool)',
    '',
    ...rows,
    '',
    'Computed by the tool: per dn and material, longest segment first, each into the first stock piece it still fits (first-fit decreasing). No saw-cut allowance; remainder_mm is not used. Check against the fabricator\'s practice.',
    ...notPacked.map((s) => `- ${s.seg_id}: ${s.length_mm} mm is longer than its ${s.stock_mm} mm stock; not packed: needs a joint or longer stock (engineer)`),
  ]
  return lines.join('\n')
}
