// The row anchor and the gap fill on the container path (docs/tryitout-post-run-check.md, "Rows the agent left out"):
// the pi instruction names the items, and a result that left one out is completed by the tool. Harness as in
// piRunner.postRunCheck.test.ts.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'

vi.mock('../tryItOutPrompts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../tryItOutPrompts')>()
  return {
    ...actual,
    loadPiSkill: vi.fn(async (slug: string) => ({
      basePrompt: 'BASE',
      skillMarkdown: `---\nname: ${slug}\ndescription: d\n---\nBODY`,
    })),
  }
})

type Fake = import('./runtimeFake').FakeRuntime
type Ctx = Parameters<Parameters<Fake['scriptExec']>[0]>[0]
let tmpDir: string
let jobsMod: typeof import('../tryItOutJobs')
let runJobInContainer: typeof import('./piRunner').runJobInContainer
let svcMod: typeof import('./service')
let fakeMod: typeof import('./runtimeFake')
let cfgMod: typeof import('./runnerConfig')
let proxy: typeof import('./llmProxy')
let fx: typeof import('./piFixtures')


const W = 'data/tryitout-prompts/warranty-register-check'
const W_INPUT = readFileSync(`${W}/sample-warranty-register.txt`, 'utf8')
const W_KEY = readFileSync(`${W}/example-result.md`, 'utf8')
const W_CUT = W_KEY.replace('| W-07 | - | - | - | Y | Y | Y | data-incomplete |\n', '')

beforeAll(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), 'tryitout-postrun-pi-test-'))
  process.env.TRYITOUT_WORK_DIR = tmpDir
  jobsMod = await import('../tryItOutJobs')
  ;({ runJobInContainer } = await import('./piRunner'))
  svcMod = await import('./service')
  fakeMod = await import('./runtimeFake')
  cfgMod = await import('./runnerConfig')
  proxy = await import('./llmProxy')
  fx = await import('./piFixtures')
})

afterAll(async () => {
  delete process.env.TRYITOUT_WORK_DIR
  await rm(tmpDir, { recursive: true, force: true })
})

beforeEach(() => {
  jobsMod.__resetJobs()
  proxy.__resetProxy()
})

afterEach(() => {
  svcMod.__setTryItOutServiceForTests(null)
})

/** A container run whose agent writes `result` to output/result.md; returns the job's events and artifact entries. */
async function run(slug: string, upload: string | null, result: string, task = 'Compile the attached upload') {
  const runtime: Fake = fakeMod.createFakeRuntime()
  const svc = svcMod.createTryItOutService({ runtime, config: cfgMod.parseRunnerConfig({}), instanceId: 't' })
  svcMod.__setTryItOutServiceForTests(svc)
  let staged: { task: string; upload: string | null } | null = null
  let cmd: string[] = []
  runtime.scriptExec((ctx: Ctx) => {
    if (ctx.cmd[0] === 'timeout') {
      cmd = ctx.cmd
      const read = (f: string) => {
        const v = ctx.files.get(`${ctx.workingDir}/input/${f}`)
        return v instanceof Uint8Array ? v : undefined // the fake also stores directory markers
      }
      const up = read('upload.txt')
      staged = { task: strFromU8(read('task.txt')!), upload: up ? strFromU8(up) : null }
      ctx.files.set(`${ctx.workingDir}/output/result.md`, new TextEncoder().encode(result))
      ctx.stdout(fx.PI_SUCCESS_STREAM)
    }
    return 0
  })
  const job = jobsMod.createJob(slug, task, upload === null ? null : new File(['x'], 'in.txt'), 'anon:s1')
  if (upload !== null) {
    const p = jobsMod.inputFilePath(job.jobId)
    await mkdir(dirname(p), { recursive: true })
    await writeFile(p, upload, 'utf-8')
  }
  jobsMod.setStatus(job.jobId, 'running')
  await runJobInContainer(job.jobId)
  const j = jobsMod.getJob(job.jobId)!
  const entries = j.status === 'succeeded' ? unzipSync(new Uint8Array(await readFile(jobsMod.artifactZipPath(job.jobId)))) : {}
  return { status: j.status, events: j.events.map((e) => e.summary), entries, staged: staged as { task: string; upload: string | null } | null, cmd, check: j.check }
}

describe('row anchor and gap fill, container path', () => {
  it('the pi instruction names every item, after the staged inputs and before pi starts', async () => {
    const r = await run('warranty-register-check', W_INPUT, W_KEY, 'Check the register')
    expect(r.cmd.at(-1)).toBe(
      '/skill:warranty-register-check Follow the skill. Inputs are in ./input (task.txt and upload.txt). Write all deliverables as files in ./output. The input has 7 items: W-01, W-02, W-03, W-04, W-05, W-06, W-07. Every section of the result that lists the items must have every one of them, in this order; leave none out, also not the last one.',
    )
    const at = r.events.indexOf('tool step: the run instruction names every item the result must cover, in input order')
    expect(at).toBeGreaterThan(-1)
    expect(at).toBeLessThan(r.events.indexOf('starting pi…'))
    // The staged upload is still the visitor's file, byte for byte.
    expect(r.staged!.upload).toBe(W_INPUT)
  })

  it('the last row left out: the artifact has the completed result.md and the agent’s result.agent.md', async () => {
    const r = await run('warranty-register-check', W_INPUT, W_CUT, 'Check the register')
    expect(r.status).toBe('succeeded')
    expect(Object.keys(r.entries).sort()).toEqual(['result.agent.md', 'result.md', 'warranty-status-check.md'])
    expect(strFromU8(r.entries['result.agent.md'])).toBe(W_CUT)
    expect(strFromU8(r.entries['result.md'])).toMatch(/^Completed by the tool: the agent left out item W-07\./)
    expect(strFromU8(r.entries['result.md'])).toContain(W_KEY)
    expect(r.check!.status).toBe('match')
    expect(r.events.at(-1)).toBe('agent settled (clean exit)')
  })

  it('an agent without a tool check: no anchor, the instruction as before', async () => {
    const r = await run('demo-rfi-triage', 'RFI text', 'triage result')
    expect(r.cmd.at(-1)).toBe('/skill:demo-rfi-triage Follow the skill. Inputs are in ./input (task.txt and upload.txt). Write all deliverables as files in ./output.')
    expect(r.events.some((e) => e.includes('names every item'))).toBe(false)
  })

  it('scope-rule-drafter: the anchor names the note sentences of the task', async () => {
    const dir = 'data/tryitout-prompts/scope-rule-drafter'
    const notes = 'Exhaust valves in the basement storage rooms are supplied by the owner.\nKitchen hood ducts are delivered by the kitchen supplier.'
    const r = await run('scope-rule-drafter', readFileSync(`${dir}/sample-element-facts.txt`, 'utf8'), readFileSync(`${dir}/example-result.md`, 'utf8'), notes)
    expect(r.cmd.at(-1)).toContain('The input has 2 note sentences (S-1 is the first): S-1, S-2. Every section')
  })
})
