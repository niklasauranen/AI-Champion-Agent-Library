import { describe, expect, it } from 'vitest'
import { insertAfterSection, pipeTable, replaceSection, sectionLines, tableRecords, takeSection } from './resultSections'

const DOC = ['# Title', '', '## One', 'a', '', '## Two', '| x | y |', '|---|---|', '| 1 | 2 |', '', '## Three', 'c'].join('\n')

describe('result sections', () => {
  it('reads a section and its pipe table (outer pipes optional, separator skipped)', () => {
    expect(sectionLines(DOC, 'two')).toEqual(['| x | y |', '|---|---|', '| 1 | 2 |', ''])
    expect(tableRecords(pipeTable(sectionLines(DOC, 'Two'))!)).toEqual([{ x: '1', y: '2' }])
    expect(pipeTable(['x | y', '1 | 2'])).toEqual({ header: ['x', 'y'], rows: [['1', '2']] })
    expect(sectionLines(DOC, 'Four')).toBeNull()
  })

  it('replaces, takes out and inserts after a section, keeping the others', () => {
    expect(replaceSection(DOC, 'One', '## One\nb')).toBe(['# Title', '', '## One', 'b', '', '## Two', '| x | y |', '|---|---|', '| 1 | 2 |', '', '## Three', 'c'].join('\n'))
    const t = takeSection(DOC, 'Two')!
    expect(t.section).toBe('## Two\n| x | y |\n|---|---|\n| 1 | 2 |')
    expect(t.text).toBe('# Title\n\n## One\na\n\n## Three\nc')
    expect(insertAfterSection(DOC, 'Three', '## Four\nd')).toBe(`${DOC}\n\n## Four\nd\n`)
    expect(replaceSection(DOC, 'Nope', 'x')).toBeNull()
  })

  it('keeps CRLF line ends', () => {
    const crlf = DOC.replace(/\n/g, '\r\n')
    expect(takeSection(crlf, 'One')!.text).toBe('# Title\r\n\r\n## Two\r\n| x | y |\r\n|---|---|\r\n| 1 | 2 |\r\n\r\n## Three\r\nc')
  })
})
