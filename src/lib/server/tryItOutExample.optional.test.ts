// example.yaml `optional_sections` (docs/tryitout-example.md): sections of the example file an upload may leave out.
// A new file, so the existing loader tests stay unmodified.
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EXAMPLE_FILE, loadTryItOutExample } from './tryItOutExample'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tryitout-optional-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function agent(slug: string, files: Record<string, string>): void {
  mkdirSync(join(root, slug), { recursive: true })
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, slug, name), text)
}
const FILE = '# SAMPLE\n## RFQ\nid,qty\nR-1,2\n## SCORES (engineer)\ncriterion,A\nrefs,8\n'

describe('optional_sections', () => {
  it('is loaded as optionalSections; names match the file sections by kind', async () => {
    agent('a', { [EXAMPLE_FILE]: 'task: T\nfile: in.txt\noptional_sections: [scores]\n', 'in.txt': FILE })
    expect((await loadTryItOutExample('a', root))!.optionalSections).toEqual(['scores'])
  })
  it('is absent when not set', async () => {
    agent('a', { [EXAMPLE_FILE]: 'task: T\nfile: in.txt\n', 'in.txt': FILE })
    expect(await loadTryItOutExample('a', root)).not.toHaveProperty('optionalSections')
  })
  it('rejects a name that is not a section of the file, an empty list, and a list without a file', async () => {
    agent('a', { [EXAMPLE_FILE]: 'task: T\nfile: in.txt\noptional_sections: [CRITERIA]\n', 'in.txt': FILE })
    await expect(loadTryItOutExample('a', root)).rejects.toThrow(/optional_sections: not a ## section of in.txt: CRITERIA/)
    agent('b', { [EXAMPLE_FILE]: 'task: T\nfile: in.txt\noptional_sections: []\n', 'in.txt': FILE })
    await expect(loadTryItOutExample('b', root)).rejects.toThrow(/optional_sections/)
    agent('c', { [EXAMPLE_FILE]: 'task: T\noptional_sections: [SCORES]\n' })
    await expect(loadTryItOutExample('c', root)).rejects.toThrow(/optional_sections needs a file/)
  })
  it('the shipped quote comparison example lets an upload leave out ## SCORES', async () => {
    expect((await loadTryItOutExample('quote-comparison'))!.optionalSections).toEqual(['SCORES'])
  })
})
