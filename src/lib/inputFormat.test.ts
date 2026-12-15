import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { checkInputFormat, inputLayout, sectionKind, UPLOAD_LIMIT_BYTES } from './inputFormat'
import { inputTemplate } from './inputTemplate'

const EXAMPLE = [
  '# SYNTHETIC SAMPLE',
  '## RFQ',
  'rfq_line,description,qty,unit',
  'R-01,Copper pipe 22 mm,120,m',
  '## QUOTE A',
  'supplier: SynSupplier A',
  'rfq_line,offered_item,qty,unit,unit_price',
  'R-01,Copper pipe 22,120,m,9.80',
  '## QUOTE B',
  'supplier: SynSupplier B',
  'rfq_line,offered_item,qty,unit,unit_price',
  'R-01,Copper pipe,120,m,9.45',
  '## RULES',
  'rules:1: a rule, with a comma',
].join('\n')

const messages = (text: string, example: string | null = EXAMPLE) => checkInputFormat(text, example).map((i) => `${i.level} ${i.line ?? '-'}: ${i.message}`)

describe('inputLayout', () => {
  it('groups sections and tables with their line numbers; settings, notes and numbered lines are not tables', () => {
    const l = inputLayout(EXAMPLE)
    expect(l.map((s) => s.name)).toEqual([null, 'RFQ', 'QUOTE A', 'QUOTE B', 'RULES'])
    expect(l[2].tables).toEqual([{ header: ['rfq_line', 'offered_item', 'qty', 'unit', 'unit_price'], headerLine: 7, rows: [{ line: 8, cells: ['R-01', 'Copper pipe 22', '120', 'm', '9.80'] }] }])
    expect(l[4].tables).toEqual([])
  })
  it('reads bar tables, pipe tables and quoted CSV values', () => {
    const l = inputLayout(['a | b', '1 | 2', '', '| c | d |', '|---|---|', '| 3 | 4 |', '', 'e,f', '"x, y",z'].join('\n'))
    expect(l[0].tables.map((t) => [t.header, t.rows.map((r) => r.cells)])).toEqual([
      [['a', 'b'], [['1', '2']]],
      [['c', 'd'], [['3', '4']]],
      [['e', 'f'], [['x, y', 'z']]],
    ])
  })
})

describe('sectionKind', () => {
  it('ignores case, a (...) note and a one-letter or numeric id', () => {
    expect(['QUOTE A', 'Quote d', 'QUOTE 12', 'EPD EXCERPT (SYNTHETIC)', 'epd excerpt', 'E-BOM'].map(sectionKind)).toEqual(['QUOTE', 'QUOTE', 'QUOTE', 'EPD EXCERPT', 'EPD EXCERPT', 'E-BOM'])
  })
})

describe('checkInputFormat', () => {
  it('the example itself has no issues; a fourth quote is fine', () => {
    expect(messages(EXAMPLE)).toEqual([])
    expect(messages(`${EXAMPLE}\n## QUOTE D\nrfq_line,offered_item,qty,unit,unit_price\nR-01,Pipe,120,m,9.10`)).toEqual([])
  })

  it('flags a row with a different number of values than its header, by line', () => {
    const text = EXAMPLE.replace('R-01,Copper pipe 22,120,m,9.80', 'R-01,Copper pipe 22,120,m')
    expect(messages(text)).toEqual(['error 8: 4 values; the header on line 7 has 5 columns.'])
  })

  it('flags missing sections and columns as errors, extra ones as notes', () => {
    const text = EXAMPLE.replace(/## RULES[\s\S]*$/, '## EXTRA\nnote: x').replace('rfq_line,description,qty,unit', 'rfq_line,description,qty,unit_of_measure')
    expect(messages(text)).toEqual([
      'error -: Section ## RULES is missing (the example has it).',
      'error 3: Header is missing the column unit (the example has rfq_line, description, qty, unit).',
      'note 3: Column unit_of_measure is not in the example; the agent may not use it.',
      'note 13: Section ## EXTRA is not in the example; the agent may not use it.',
    ])
  })

  it('flags a section without the table the example has, and a header without rows', () => {
    const text = EXAMPLE.replace('rfq_line,description,qty,unit\nR-01,Copper pipe 22 mm,120,m', 'some text').replace('R-01,Copper pipe,120,m,9.45', '')
    expect(messages(text)).toEqual(['error 2: ## RFQ: no table with the columns rfq_line, description, qty, unit (the example has one).', 'note 10: No rows under this header.'])
  })

  it('an example without headings: its table is compared with the first table of the upload', () => {
    const ex = '# SAMPLE\nid,name,qty\nA,x,1'
    expect(messages('id,name\nA,x', ex)).toEqual(['error 1: Header is missing the column qty (the example has id, name, qty).'])
    expect(messages('## ITEMS\nid,name,qty\nA,x,1', ex)).toEqual([])
  })

  it('an optional section may be left out; when present it is still compared', () => {
    const noRules = EXAMPLE.replace(/## RULES[\s\S]*$/, '')
    expect(messages(noRules)).toEqual(['error -: Section ## RULES is missing (the example has it).'])
    expect(checkInputFormat(noRules, EXAMPLE, undefined, ['rules'])).toEqual([])
    expect(checkInputFormat(EXAMPLE.replace('rfq_line,description,qty,unit', 'rfq_line,description,qty'), EXAMPLE, undefined, ['RFQ']).map((i) => i.line)).toEqual([3, 4])
  })

  it('without an example only the file itself is checked', () => {
    expect(messages('a,b\n1,2,3\n## ANY\nx', null)).toEqual(['error 2: 3 values; the header on line 1 has 2 columns.'])
  })

  it('empty, binary and oversized files', () => {
    expect(messages('  \n', null)).toEqual(['error -: The file is empty.'])
    expect(messages('PK\u0003\u0004\u0000\u0000', EXAMPLE)).toEqual(['error -: This is not a plain text file (for example an Excel or PDF file). Save it as .txt or .csv.'])
    expect(checkInputFormat('a,b\n1,2', null, UPLOAD_LIMIT_BYTES + 1)[0].message).toMatch(/upload limit is 200 KB, so the run will be refused/)
  })
})

describe('the shipped examples', () => {
  const dir = join(process.cwd(), 'data/tryitout-prompts')
  const files = readdirSync(dir)
    .filter((s) => existsSync(join(dir, s, 'example.yaml')))
    .map((s) => [s, readFileSync(join(dir, s, /^file:\s*(\S+)/m.exec(readFileSync(join(dir, s, 'example.yaml'), 'utf8'))![1]), 'utf8')] as const)

  it('there are examples to check', () => expect(files.length).toBeGreaterThan(20))
  it.each(files)('%s: its example passes against itself', (_slug, text) => {
    expect(checkInputFormat(text, text)).toEqual([])
  })
  it.each(files)('%s: its empty template has no errors (only "no rows" notes)', (_slug, text) => {
    const issues = checkInputFormat(inputTemplate(text), text)
    expect(issues.filter((i) => i.level === 'error')).toEqual([])
    expect(issues.every((i) => i.message === 'No rows under this header.')).toBe(true)
  })
})
