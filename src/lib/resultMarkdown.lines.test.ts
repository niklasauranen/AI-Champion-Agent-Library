// Input-mode tables keep the source line of their header and rows (the upload preview marks rows by line,
// src/lib/inputFormat.ts). A new file, so the existing resultMarkdown tests stay unmodified.
import { describe, it, expect } from 'vitest'
import { parseDocument, type Block } from './resultMarkdown'

const tables = (b: Block[]) => b.filter((x): x is Extract<Block, { kind: 'table' }> => x.kind === 'table')

describe('parseDocument table lines', () => {
  it('input mode: CSV, bar and pipe tables carry their 1-based lines; separator rows are skipped', () => {
    const t = ['# SAMPLE', '## A', 'id,name', 'K1,x', 'K2,y', '', 'a | b', '1 | 2', '', '| c |', '|---|', '| 3 |'].join('\n')
    expect(tables(parseDocument(t, 'input')).map((x) => x.at)).toEqual([
      { header: 3, rows: [4, 5] },
      { header: 7, rows: [8] },
      { header: 10, rows: [12] },
    ])
  })
  it('CRLF text counts lines the same way', () => {
    expect(tables(parseDocument('## A\r\nid,name\r\nK1,x', 'input'))[0].at).toEqual({ header: 2, rows: [3] })
  })
  it('result mode adds no lines', () => {
    expect(tables(parseDocument('| a |\n|---|\n| 1 |'))[0]).not.toHaveProperty('at')
  })
})
