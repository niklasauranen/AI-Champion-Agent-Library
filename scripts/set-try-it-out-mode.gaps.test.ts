// E3: edge cases of scripts/set-try-it-out-mode.ts not covered by set-try-it-out-mode.test.ts.
// The runnable agents are derived from the prompt folders (a folder with a SKILL.md), so most cases use a temporary
// prompts folder and do not depend on which agents ship.
import { afterEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runnableSlugs, setTryItOutMode } from './set-try-it-out-mode.js'

const dirs: string[] = []
function tmp(prefix: string): string {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
const tmpDb = (): string => join(tmp('mode-gaps-'), 'c.db')
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** A prompts folder: each slug gets a folder with a SKILL.md; `bare` slugs get a folder without one. */
function prompts(slugs: string[], bare: string[] = []): string {
  const root = tmp('mode-prompts-')
  for (const s of slugs) {
    mkdirSync(join(root, s))
    writeFileSync(join(root, s, 'SKILL.md'), `---\nname: ${s}\n---\n`)
  }
  for (const s of bare) mkdirSync(join(root, s))
  return root
}

function seed(path: string, rows: Array<{ slug: string; mode?: string; url?: string; tpl?: string }>) {
  const db = new Database(path)
  db.exec(`CREATE TABLE agents (
    slug TEXT PRIMARY KEY,
    try_it_out_mode TEXT NOT NULL DEFAULT 'none',
    try_it_out_url TEXT,
    try_it_out_task_template TEXT,
    title TEXT NOT NULL DEFAULT 't')`)
  const ins = db.prepare('INSERT INTO agents (slug, try_it_out_mode, try_it_out_url, try_it_out_task_template) VALUES (?,?,?,?)')
  for (const r of rows) ins.run(r.slug, r.mode ?? 'none', r.url ?? null, r.tpl ?? null)
  db.close()
}

function read(path: string) {
  const db = new Database(path, { readonly: true })
  const rows = db.prepare('SELECT slug, try_it_out_mode m, try_it_out_url u, try_it_out_task_template t, title FROM agents ORDER BY slug').all()
  db.close()
  return rows as Array<{ slug: string; m: string; u: string | null; t: string | null; title: string }>
}

describe('runnableSlugs', () => {
  it('is every prompt folder with a SKILL.md, sorted by name; a folder without one and a loose file are not agents', () => {
    const dir = prompts(['qto-normalization', 'bms-digital-twin', 'new-pack-agent'], ['half-done'])
    writeFileSync(join(dir, 'README.md'), 'x')
    expect(runnableSlugs(dir)).toEqual(['bms-digital-twin', 'new-pack-agent', 'qto-normalization'])
  })

  it('the shipped folders: every agent with a skill, the 22 of the first releases among them, and no external agent', () => {
    const shipped = join(process.cwd(), 'data', 'tryitout-prompts')
    const withSkill = readdirSync(shipped).filter((s) => existsSync(join(shipped, s, 'SKILL.md'))).sort()
    const slugs = runnableSlugs(shipped)
    expect(slugs).toEqual(withSkill)
    expect(slugs.length).toBeGreaterThanOrEqual(22)
    for (const s of ['etim-classification-repair', 'qto-normalization', 'ifc-ebom-compiler', 'scope-rule-drafter', 'warranty-register-check']) {
      expect(slugs).toContain(s)
    }
    expect(slugs).not.toContain('airo')
  })

  it('a missing prompts folder throws instead of making nothing runnable', () => {
    expect(() => runnableSlugs(join(tmpdir(), 'definitely-not-here-xyz'))).toThrow()
  })
})

describe('setTryItOutMode edge cases', () => {
  const SLUGS = ['bms-digital-twin', 'clash-prioritization', 'etim-classification-repair', 'new-pack-agent']

  it('sets ABSOLUTE values: stale url and task template on the targeted rows are cleared', () => {
    const p = tmpDb()
    seed(p, SLUGS.map((slug, i) => ({ slug, mode: 'link', url: `https://x${i}`, tpl: `T${i}` })))
    setTryItOutMode(p, prompts(SLUGS))
    expect(read(p).map((r) => [r.slug, r.m, r.u, r.t])).toEqual(SLUGS.map((s) => [s, 'runnable', null, null]))
  })

  it('a newly added agent folder becomes runnable with no list to edit', () => {
    const p = tmpDb()
    seed(p, [...SLUGS.map((slug) => ({ slug })), { slug: 'later-agent' }])
    const dir = prompts(SLUGS)
    setTryItOutMode(p, dir)
    expect(read(p).find((r) => r.slug === 'later-agent')?.m).toBe('none')
    mkdirSync(join(dir, 'later-agent'))
    writeFileSync(join(dir, 'later-agent', 'SKILL.md'), '---\nname: later-agent\n---\n')
    setTryItOutMode(p, dir)
    expect(read(p).find((r) => r.slug === 'later-agent')?.m).toBe('runnable')
  })

  it('never touches rows other than the targeted slugs (an external link agent keeps its link)', () => {
    const p = tmpDb()
    seed(p, [
      ...SLUGS.map((slug) => ({ slug })),
      { slug: 'airo', mode: 'external', url: 'https://keep', tpl: 'keep' },
      { slug: 'demo-rfi-triage-2', mode: 'runnable' },
      { slug: 'half-done', mode: 'none' },
    ])
    setTryItOutMode(p, prompts(SLUGS, ['half-done']))
    const other = read(p).filter((r) => !SLUGS.includes(r.slug))
    expect(other.map((r) => [r.slug, r.m, r.u, r.t])).toEqual([
      ['airo', 'external', 'https://keep', 'keep'],
      ['demo-rfi-triage-2', 'runnable', null, null],
      ['half-done', 'none', null, null],
    ])
  })

  it('returns results in name order with one changed row each', () => {
    const p = tmpDb()
    seed(p, [...SLUGS].reverse().map((slug) => ({ slug })))
    expect(setTryItOutMode(p, prompts([...SLUGS].reverse()))).toEqual(SLUGS.map((slug) => ({ slug, mode: 'runnable', changes: 1 })))
  })

  it('an already-correct row still counts as one change (SQLite counts matched rows)', () => {
    const p = tmpDb()
    seed(p, SLUGS.map((slug) => ({ slug, mode: 'runnable' })))
    expect(setTryItOutMode(p, prompts(SLUGS)).map((r) => r.changes)).toEqual([1, 1, 1, 1])
  })

  it('a missing row throws naming that slug', () => {
    const p = tmpDb()
    seed(p, [{ slug: 'bms-digital-twin' }])
    expect(() => setTryItOutMode(p, prompts(SLUGS))).toThrow(/no row matched slug 'clash-prioritization'.*ingest/)
  })

  it('OBSERVATION: the update is not transactional, so a missing second slug leaves the first row already updated', () => {
    const p = tmpDb()
    seed(p, [{ slug: 'bms-digital-twin', mode: 'link', url: 'https://x' }])
    expect(() => setTryItOutMode(p, prompts(SLUGS))).toThrow()
    const row = read(p)[0]
    expect(row.m).toBe('runnable') // partial application; harmless because values are absolute and re-run converges
    expect(row.u).toBeNull()
  })

  it('the shipped prompt folders against a database without their rows: the first agent in name order is named', () => {
    const p = tmpDb()
    seed(p, [])
    const first = runnableSlugs(join(process.cwd(), 'data', 'tryitout-prompts'))[0]
    expect(() => setTryItOutMode(p)).toThrow(new RegExp(`no row matched slug '${first}'`))
  })

  it('a database without the agents table throws a SQLite error and closes the handle (file stays usable)', () => {
    const p = tmpDb()
    new Database(p).close()
    expect(() => setTryItOutMode(p, prompts(SLUGS))).toThrow(/no such table|agents/)
    const db = new Database(p)
    db.exec('CREATE TABLE z (a)')
    db.close()
  })

  it('a missing database file is created empty by SQLite, then fails on the missing table', () => {
    const p = tmpDb()
    expect(existsSync(p)).toBe(false)
    expect(() => setTryItOutMode(p, prompts(SLUGS))).toThrow(/no such table/)
  })

  it('a path in a non-existent directory throws instead of creating directories', () => {
    expect(() => setTryItOutMode(join(tmpdir(), 'definitely-not-here-xyz', 'c.db'), prompts(SLUGS))).toThrow()
  })

  it('a case-differing slug does not match (slugs are exact)', () => {
    const p = tmpDb()
    seed(p, [{ slug: 'BMS-Digital-Twin' }, ...SLUGS.slice(1).map((slug) => ({ slug }))])
    expect(() => setTryItOutMode(p, prompts(SLUGS))).toThrow(/bms-digital-twin/)
  })
})
