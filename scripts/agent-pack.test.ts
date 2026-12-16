// Agent packs (docs/agent-pack.md): the author's check, the maintainer's add and record, on the template pack and on
// broken copies of it, in temporary folders. Nothing here touches the shipped data or calls a model.
import { afterEach, describe, expect, it } from 'vitest'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse as parseYaml } from 'yaml'
import {
  addPack,
  buildEntry,
  checkPack,
  main,
  MARKER,
  PackSchema,
  recordedLabel,
  recordExample,
  sampleErrors,
  scanWords,
  skillErrors,
  upsertGaps,
  upsertInventory,
  withResult,
} from './agent-pack.js'
import { runnableSlugs } from './set-try-it-out-mode.js'
import { validateEntryFile } from './validate-entries.js'
import { loadTryItOutExample } from '../src/lib/server/tryItOutExample.js'

const TEMPLATE = join(process.cwd(), 'docs', 'templates', 'agent-pack')
const SLUG = 'toolbox-talk-attendance-check'
const SHIPPED = join(process.cwd(), 'data', 'tryitout-prompts')
const WORDS = ['acmecorp', 'zorblax'] // invented: the real list is never in the repository

const dirs: string[] = []
function tmp(prefix = 'pack-test-'): string {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** A copy of the template pack, changed by `edit` (file name -> new text, or null to delete). */
function pack(edit: Record<string, string | null | ((s: string) => string)> = {}): string {
  const d = join(tmp(), 'pack')
  cpSync(TEMPLATE, d, { recursive: true })
  for (const [name, v] of Object.entries(edit)) {
    const p = join(d, name)
    if (v === null) rmSync(p)
    else writeFileSync(p, typeof v === 'function' ? v(readFileSync(p, 'utf8')) : v)
  }
  return d
}

/** A small library root: one hand-made entry and prompt folder, and copies of the two doc lists. */
function root(): string {
  const r = tmp('pack-root-')
  mkdirSync(join(r, 'data', 'agents'), { recursive: true })
  mkdirSync(join(r, 'data', 'tryitout-prompts'), { recursive: true })
  mkdirSync(join(r, 'docs'), { recursive: true })
  copyFileSync('data/agents/punch-list-closure-check.yaml', join(r, 'data', 'agents', 'punch-list-closure-check.yaml'))
  cpSync(join(SHIPPED, 'punch-list-closure-check'), join(r, 'data', 'tryitout-prompts', 'punch-list-closure-check'), { recursive: true })
  // The lists as shipped, without rows of the template agent in case it was ever added for real.
  for (const f of ['consortium-agents-inventory.md', 'consortium-agents-gaps.md']) writeFileSync(join(r, 'docs', f), shippedDoc(f))
  return r
}

function shippedDoc(f: string): string {
  return readFileSync(join('docs', f), 'utf8')
    .split('\n')
    .filter((l) => !l.includes(`| ${SLUG} |`) && !l.includes(`data/agents/${SLUG}.yaml`))
    .join('\n')
}

const add = (dir: string, r: string, extra: Partial<Parameters<typeof addPack>[1]> = {}) =>
  addPack(dir, { root: r, words: WORDS, golden: false, now: new Date('2026-12-16T10:00:00Z'), ...extra })

const gapRows = (r: string) => readFileSync(join(r, 'docs', 'consortium-agents-gaps.md'), 'utf8').split('\n').filter((l) => l.includes(`| ${SLUG} |`))

describe('the template pack', () => {
  it('passes the check, with the slug made from its name', async () => {
    const c = await checkPack(TEMPLATE, { words: WORDS })
    expect(c.errors).toEqual([])
    expect(c.generated?.slug).toBe(SLUG)
  })

  it('gives an entry that passes the entry validator with the fixed fields filled in', async () => {
    const c = await checkPack(TEMPLATE)
    const p = join(tmp(), `${SLUG}.yaml`)
    writeFileSync(p, c.generated!.entry)
    expect(validateEntryFile(p)).toMatchObject({ status: 'ok' })
    const e = parseYaml(c.generated!.entry)
    expect(e).toMatchObject({
      component_type: 'Agent',
      id: `aic-${SLUG}-001`,
      name: 'Toolbox Talk Attendance Check',
      llm_config: { name: 'gpt-4.1-mini', default_generation_parameters: { max_tokens: 16384, temperature: 0.2 } },
      human_in_the_loop: true,
      metadata: { draft_for_review: true, stage: 'site-handover', maturity: 'experimental', sample_data: { kind: 'synthetic' } },
    })
    expect(e.metadata.tags[0]).toBe('site-handover')
    expect(e.metadata.data_sources[0]).toBe(`Synthetic sample in data/tryitout-prompts/${SLUG}/`)
    expect(e.metadata.agent_no).toBeUndefined()
    expect(e.system_prompt).toMatch(/DRAFT/)
    expect(c.generated!.entry.startsWith(MARKER)).toBe(true)
    expect(c.generated!.entry).toContain('# NOTE: llm_config is present for schema shape consistency only.')
  })

  it('a summary without the word draft gets the draft sentence', () => {
    const p = PackSchema.parse(parseYaml(readFileSync(join(TEMPLATE, 'agent.yaml'), 'utf8')))
    const e = parseYaml(buildEntry(SLUG, { ...p, summary: 'Compares a sheet with a list and marks each worker.' }))
    expect(e.description).toBe('Compares a sheet with a list and marks each worker. Output is a draft for engineer review.')
  })
})

describe('the rules match the shipped agents', () => {
  const slugs = runnableSlugs(SHIPPED)
  it.each(slugs)('%s: its skill passes the pack skill rules', async (slug) => {
    expect(await skillErrors(slug, readFileSync(join(SHIPPED, slug, 'SKILL.md'), 'utf8'))).toEqual([])
  })
  it.each(slugs)('%s: its sample passes the pack sample rules', async (slug) => {
    const ex = (await loadTryItOutExample(slug, SHIPPED))!
    if (ex.file) expect(sampleErrors(ex.file.name, ex.file.text)).toEqual([])
  })
  it('every shipped recorded run uses the label agent:record writes', () => {
    const labels = slugs
      .map((s) => /^result_label:\s*(.+)$/m.exec(readFileSync(join(SHIPPED, s, 'example.yaml'), 'utf8'))?.[1] ?? '')
      .filter((l) => l.startsWith('A recorded run'))
    expect(labels.length).toBeGreaterThanOrEqual(8)
    for (const l of labels) {
      const m = /\((gpt-[\w.-]+), (\d{1,2}) (\w{3}) (\d{4})\)/.exec(l)!
      expect(recordedLabel(m[1], new Date(`${m[3]} ${m[2]}, ${m[4]}`))).toBe(l)
    }
    expect(recordedLabel('gpt-4.1-mini', new Date(2026, 11, 3))).toBe(
      'A recorded run of the AI model (gpt-4.1-mini, 3 Dec 2026) on this example input, shown as it came out. Not checked by a tool.',
    )
  })
})

describe('a pack that does not fit is refused with the reason', () => {
  const cases: Array<[string, Record<string, string | null | ((s: string) => string)>, RegExp]> = [
    ['an extra file', { 'notes.docx': 'x' }, /notes\.docx: not part of an agent pack/],
    ['a result from the author', { 'example-result.md': 'x' }, /example-result\.md: leave it out/],
    ['no skill', { 'SKILL.md': null }, /SKILL\.md: missing/],
    ['two samples', { 'sample-second.txt': '# synthetic\n' }, /exactly one sample/],
    ['a sample name with capitals', { 'sample-attendance.txt': null, 'sample-Crew.txt': readFileSync(join(TEMPLATE, 'sample-attendance.txt'), 'utf8') }, /sample-<lowercase-words>\.txt/],
    ['a sample without the synthetic line', { 'sample-attendance.txt': (s) => s.replace('# SYNTHETIC SAMPLE - invented data.', '# Crew data.') }, /first line must say the data is synthetic/],
    ['a sample without a table', { 'sample-attendance.txt': '# SYNTHETIC SAMPLE - invented.\nJust some text.\n' }, /must hold a table/],
    ['a skill named after something else', { 'SKILL.md': (s) => s.replace('name: toolbox-talk-attendance-check', 'name: toolbox') }, /"name: toolbox-talk-attendance-check"/],
    ['a skill that does not write output/result.md', { 'SKILL.md': (s) => s.replaceAll('output/result.md', 'the answer') }, /output\/result\.md/],
    ['a skill without the draft line', { 'SKILL.md': (s) => s.replace('Draft for site supervisor review.', 'Done.') }, /Draft for \.\.\. review/],
    ['a | in the purpose (it goes into a table)', { 'agent.yaml': (s) => s.replace(/^purpose: .*$/m, 'purpose: Reads a sheet | drafts a status per worker') }, /purpose: must not contain \|/],
    ['an unknown field', { 'agent.yaml': (s) => `${s}\nagent_no: 21\n` }, /Unrecognized key.*agent_no|agent_no/],
    ['a tool step in the flowchart', { 'agent.yaml': (s) => s.replace('  output: Draft status table', '  tool_check: A tool checks it\n  output: Draft status table') }, /flow.*tool_check/],
    ['five flowchart steps', { 'agent.yaml': (s) => s.replace('    - Writes the reason for each status', '    - a step one\n    - a step two\n    - Writes the reason for each status') }, /flow\.steps/],
    ['a wrong stage', { 'agent.yaml': (s) => s.replace('stage: site-handover', 'stage: handover') }, /stage/],
    ['the name of an agent with tool steps', { 'agent.yaml': (s) => s.replace('name: Toolbox Talk Attendance Check', 'name: Warranty Register Check'), 'SKILL.md': (s) => s.replace(`name: ${SLUG}`, 'name: warranty-register-check') }, /tool steps in the code/],
    ['a confidential word', { 'sample-attendance.txt': (s) => s.replace('Worker Two', 'Acmecorp Worker') }, /sample-attendance\.txt:5: confidential word "acmecorp"/],
    ['a secret-like value', { 'SKILL.md': (s) => `${s}\ntoken sk-abcdefghijklmnopqrstuvwx\n` }, /secret-like/],
  ]
  it.each(cases)('%s', async (_what, edit, reason) => {
    const c = await checkPack(pack(edit), { words: WORDS })
    expect(c.errors.join('\n')).toMatch(reason)
  })
})

describe('scanWords', () => {
  it('matches at the start of a word, case ignored, and never inside a word', () => {
    const hits = scanWords({ 'a.txt': 'Acmecorp Oy\nmacmecorp\nACMECORPS ltd\nfine line\nnon-zorblax' }, WORDS)
    expect(hits).toEqual(['a.txt:1: confidential word "acmecorp"', 'a.txt:3: confidential word "acmecorp"', 'a.txt:5: confidential word "zorblax"'])
  })
  it('works for words with letters outside ASCII', () => {
    expect(scanWords({ f: 'Kööpelö meeting\nmakööpelö' }, ['kööpelö'])).toEqual(['f:1: confidential word "kööpelö"'])
  })
})

describe('agent:add', () => {
  it('writes the entry, the prompt folder and the doc rows, and the agent is runnable', async () => {
    const r = root()
    const res = await add(TEMPLATE, r)
    expect(res.errors).toEqual([])
    expect(res.ok).toBe(true)
    expect(res.written).toEqual([
      `data/agents/${SLUG}.yaml`,
      `data/tryitout-prompts/${SLUG}/SKILL.md`,
      `data/tryitout-prompts/${SLUG}/sample-attendance.txt`,
      `data/tryitout-prompts/${SLUG}/example.yaml`,
      `data/tryitout-prompts/${SLUG}/flow.yaml`,
      'docs/consortium-agents-inventory.md',
      'docs/consortium-agents-gaps.md',
    ])
    expect(validateEntryFile(join(r, 'data', 'agents', `${SLUG}.yaml`)).status).toBe('ok')
    const ex = await loadTryItOutExample(SLUG, join(r, 'data', 'tryitout-prompts'))
    expect(ex).toMatchObject({ task: 'Compare the attendance sheet with the crew list and draft a status per worker', file: { name: 'sample-attendance.txt' }, result: null })
    expect(runnableSlugs(join(r, 'data', 'tryitout-prompts'))).toEqual(['punch-list-closure-check', SLUG])

    const inv = readFileSync(join(r, 'docs', 'consortium-agents-inventory.md'), 'utf8')
    expect(inv.indexOf('## Agents added with an agent pack')).toBeLessThan(inv.indexOf('## MCP servers'))
    expect(inv).toContain(`| Toolbox Talk Attendance Check | Site and handover | partial | data/agents/${SLUG}.yaml | Reads a toolbox talk`)
    expect(inv).toContain('Pack added 2026-12-16.')
    const shippedMax = Math.max(...shippedDoc('consortium-agents-gaps.md').split('\n').flatMap((l) => (/^\| G-(\d+) /.exec(l) ? [Number(/^\| G-(\d+) /.exec(l)![1])] : [])))
    expect(gapRows(r).map((l) => l.split('|')[1].trim())).toEqual([1, 2, 3].map((k) => `G-${String(shippedMax + k).padStart(3, '0')}`))
    expect(gapRows(r)[1]).toContain('| data | open |')
    expect(gapRows(r)[0]).toContain('| tool | open |')
  })

  it('refuses without a word list, on a word hit, and on a taken name; nothing is written', async () => {
    const r = root()
    expect((await add(TEMPLATE, r, { words: null })).errors.join()).toMatch(/no confidential-word list/)
    expect((await add(pack({ 'SKILL.md': (s) => `${s}\nZorblax\n` }), r)).errors.join()).toMatch(/confidential word "zorblax"/)
    const clash = pack({ 'agent.yaml': (s) => s.replace('name: Toolbox Talk Attendance Check', 'name: Punch List Closure Check'), 'SKILL.md': (s) => s.replace(`name: ${SLUG}`, 'name: punch-list-closure-check') })
    expect((await add(clash, r)).errors.join()).toMatch(/punch-list-closure-check already exists/)
    expect(existsSync(join(r, 'data', 'agents', `${SLUG}.yaml`))).toBe(false)
    expect(gapRows(r)).toEqual([])
  })

  it('a second entry file whose name gives the same slug is never overwritten', async () => {
    const r = root()
    writeFileSync(join(r, 'data', 'agents', 'toolbox.yaml'), 'component_type: Agent\nname: Toolbox Talk Attendance Check\nsystem_prompt: x\nllm_config:\n  name: m\n')
    expect((await add(TEMPLATE, r)).errors.join()).toMatch(/toolbox\.yaml already has an agent named/)
  })

  it('adding again needs --update; --update keeps the gap ids, drops extra rows, and refuses a hand-made entry', async () => {
    const r = root()
    await add(TEMPLATE, r)
    const ids = gapRows(r).map((l) => l.split('|')[1].trim())
    expect((await add(TEMPLATE, r)).errors.join()).toMatch(/already exists; .*--update/)
    const fewer = pack({ 'agent.yaml': (s) => s.replace('  - "Scoped to about 8 workers per run; larger crews must be batched"\n', '') })
    expect((await add(fewer, r, { update: true })).ok).toBe(true)
    const status = () => gapRows(r).map((l) => `${l.split('|')[1].trim()} ${l.split('|')[7].trim()}`)
    expect(status()).toEqual([`${ids[0]} open`, `${ids[1]} open`, `${ids[2]} closed`])
    const more = pack({ 'agent.yaml': (s) => s.replace('# One line saying', '  - "A new gap"\n  - "Another gap"\n\n# One line saying') })
    expect((await add(more, r, { update: true })).ok).toBe(true)
    const n = Number(ids[2].slice(2))
    const id = (k: number) => `G-${String(n + k).padStart(3, '0')}`
    expect(status()).toEqual([`${ids[0]} open`, `${ids[1]} open`, `${ids[2]} closed`, `${id(1)} open`, `${id(2)} open`, `${id(3)} open`])
    expect(readFileSync(join(r, 'docs', 'consortium-agents-inventory.md'), 'utf8').split(`data/agents/${SLUG}.yaml`)).toHaveLength(2)
    expect((await add(pack(), root(), { update: true })).errors.join()).toMatch(/does not exist yet/)

    const hand = pack({ 'agent.yaml': (s) => s.replace('name: Toolbox Talk Attendance Check', 'name: Punch List Closure Check'), 'SKILL.md': (s) => s.replace(`name: ${SLUG}`, 'name: punch-list-closure-check') })
    expect((await add(hand, r, { update: true })).errors.join()).toMatch(/was not made from a pack/)
  })

  it('--update keeps the saved result only when skill, task and sample are unchanged', async () => {
    const r = root()
    await add(TEMPLATE, r)
    const folder = join(r, 'data', 'tryitout-prompts', SLUG)
    const record = () => {
      writeFileSync(join(folder, 'example-result.md'), '## Worker rows\na | b\n1 | 2\n')
      writeFileSync(join(folder, 'example.yaml'), withResult(readFileSync(join(folder, 'example.yaml'), 'utf8'), 'example-result.md', 'A recorded run.'))
    }
    record()
    const same = await add(pack({ 'agent.yaml': (s) => s.replace('  - attendance\n', '  - attendance\n  - safety\n') }), r, { update: true })
    expect(same.notes).toEqual(['golden snapshot skipped (--no-golden); run: UPDATE_GOLDEN=1 npx vitest run scripts/flag-off.golden.test.ts'])
    expect((await loadTryItOutExample(SLUG, join(r, 'data', 'tryitout-prompts')))?.result?.label).toBe('A recorded run.')

    const changed = await add(pack({ 'SKILL.md': (s) => s.replace('about 8 workers', 'about 9 workers') }), r, { update: true })
    expect(changed.notes[0]).toMatch(/saved result was removed: record it again/)
    expect(changed.removed).toEqual([`data/tryitout-prompts/${SLUG}/example-result.md`])
    expect((await loadTryItOutExample(SLUG, join(r, 'data', 'tryitout-prompts')))?.result).toBeNull()
  })

  it('a renamed sample replaces the old one', async () => {
    const r = root()
    await add(TEMPLATE, r)
    const text = readFileSync(join(TEMPLATE, 'sample-attendance.txt'), 'utf8')
    const res = await add(pack({ 'sample-attendance.txt': null, 'sample-crew.txt': text }), r, { update: true })
    expect(res.removed).toEqual([`data/tryitout-prompts/${SLUG}/sample-attendance.txt`])
    expect(readdirSync(join(r, 'data', 'tryitout-prompts', SLUG)).sort()).toEqual(['SKILL.md', 'example.yaml', 'flow.yaml', 'sample-crew.txt'])
  })
})

describe('the doc rows', () => {
  const p = PackSchema.parse(parseYaml(readFileSync(join(TEMPLATE, 'agent.yaml'), 'utf8')))
  it('an inventory without the pack section or an MCP section gets the section at the end', () => {
    const out = upsertInventory('# Inventory\n\n| a | b |\n', SLUG, p, '2026-12-16')
    expect(out).toMatch(/\| a \| b \|\n\n## Agents added with an agent pack\n\n.+\n\n\| Agent \| Stage .+\n\| --- .+\n\| Toolbox Talk Attendance Check \|.+\|\n$/)
  })
  it('a gaps list without G- rows is refused', () => {
    expect(() => upsertGaps('# Gaps\n', SLUG, p)).toThrow(/no G- rows/)
  })
})

describe('agent:record', () => {
  const RESULT = '## Worker rows\nworker_id | status\nW-01 | present\nW-02 | absent\n\nDraft for site supervisor review.\n'
  const stub = (result: string | null, code = 0) => async () => ({ code, result })

  async function added(): Promise<string> {
    const r = root()
    await add(TEMPLATE, r)
    return r
  }

  it('saves the run as the example result with the dated label, sending the unchanged example', async () => {
    const r = await added()
    let sent: { agent: string; task: string; file?: string; plan: string } | null = null
    const res = await recordExample(SLUG, {
      root: r,
      words: WORDS,
      now: new Date(2026, 11, 16),
      run: async (o) => {
        sent = o
        return { code: 0, result: RESULT }
      },
    })
    expect(res.errors).toEqual([])
    expect(sent).toMatchObject({ agent: SLUG, task: 'Compare the attendance sheet with the crew list and draft a status per worker', plan: 'agent:record', baseUrl: 'http://localhost:5173' })
    expect(sent!.file).toBe(join(r, 'data', 'tryitout-prompts', SLUG, 'sample-attendance.txt'))
    const ex = await loadTryItOutExample(SLUG, join(r, 'data', 'tryitout-prompts'))
    expect(ex?.result).toEqual({ label: recordedLabel('gpt-4.1-mini', new Date(2026, 11, 16)), text: RESULT })
    expect(readFileSync(join(r, 'data', 'tryitout-prompts', SLUG, 'example.yaml'), 'utf8')).toMatch(/^# Try It Out example/)
  })

  it('refuses: a second recording without --replace, a result without a table, a word hit, a failed run', async () => {
    const r = await added()
    expect((await recordExample(SLUG, { root: r, words: WORDS, run: stub(RESULT) })).ok).toBe(true)
    expect((await recordExample(SLUG, { root: r, words: WORDS, run: stub(RESULT) })).errors.join()).toMatch(/--replace/)
    expect((await recordExample(SLUG, { root: r, words: WORDS, replace: true, run: stub('All fine.\n') })).errors.join()).toMatch(/no table/)
    expect((await recordExample(SLUG, { root: r, words: WORDS, replace: true, run: stub(`${RESULT}acmecorp\n`) })).errors.join()).toMatch(/confidential word "acmecorp"/)
    expect((await recordExample(SLUG, { root: r, words: WORDS, replace: true, run: stub(null, 5) })).errors.join()).toMatch(/exit 5.*npm run dev/)
    expect((await loadTryItOutExample(SLUG, join(r, 'data', 'tryitout-prompts')))?.result?.text).toBe(RESULT)
  })

  it('refuses an agent with a tool (its result is an answer key), an unknown agent and a missing word list', async () => {
    const r = await added()
    expect((await recordExample('warranty-register-check', { root: r, words: WORDS, run: stub(RESULT) })).errors.join()).toMatch(/answer key/)
    expect((await recordExample('no-such-agent', { root: r, words: WORDS, run: stub(RESULT) })).errors.join()).toMatch(/no data\/tryitout-prompts\/no-such-agent\/example\.yaml/)
    expect((await recordExample(SLUG, { root: r, words: null, run: stub(RESULT) })).errors.join()).toMatch(/no confidential-word list/)
    expect((await recordExample('../x', { root: r, words: WORDS, run: stub(RESULT) })).errors.join()).toMatch(/not an agent slug/)
  })

  it('withResult replaces earlier result lines and keeps the rest', () => {
    expect(withResult('# c\ntask: t\nresult: old.md\nresult_label: old\nfile: f.txt\n\n', 'example-result.md', 'L')).toBe(
      '# c\ntask: t\nfile: f.txt\nresult: example-result.md\nresult_label: L\n',
    )
  })
})

describe('the command line', () => {
  const io = () => {
    const out: string[] = []
    return { out, io: { out: (s: string) => out.push(s), err: (s: string) => out.push(s) } }
  }
  it('usage errors exit 2', async () => {
    for (const argv of [[], ['check'], ['nope', 'x'], ['add', '--update'], ['check', TEMPLATE, '--update'], ['record', 'x', '--model', 'y']]) {
      const o = io()
      expect(await main(argv, o.io), argv.join(' ')).toBe(2)
    }
  })
  it('check: 0 on the template, 1 on a broken pack', async () => {
    const ok = io()
    expect(await main(['check', TEMPLATE], ok.io)).toBe(0)
    expect(ok.out.at(-1)).toBe(`agent pack ready: Toolbox Talk Attendance Check (slug ${SLUG})`)
    const bad = io()
    expect(await main(['check', pack({ 'SKILL.md': null })], bad.io)).toBe(1)
    expect(bad.out.join('\n')).toMatch(/NOT ready/)
  })
})
