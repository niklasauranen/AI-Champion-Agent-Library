// src/lib/server/tryitout/postRunCheck.ts
// Server-only module — SvelteKit enforces that src/lib/server/ cannot be imported client-side.
//
// Optional per-agent check that runs after a successful Try It Out job, on the container path and the direct-model
// fallback alike (docs/tryitout-post-run-check.md). A check is deterministic own code (no model call): it reads the
// job's input and output files and returns a report. The report (and, for some agents, a spreadsheet) is added to
// the artifact as extra files, its summary (plus the first findings) goes to the progress feed, and its status is
// kept on the job for the "Checked by tool" badge (GET /api/tryitout/jobs/:id/check). A check never removes the
// agent's own files and never fails the job: a check that throws only costs the report. One exception changes a file:
// when the agent left items out and the tool's own lines for them make the check pass on every cell, the result file
// is completed with those lines and the agent's output as written is kept next to it (docs/tryitout-post-run-check.md,
// "Rows the agent left out"; src/lib/rowFill.ts). Another: for an agent whose skill leaves numbers to a tool
// (RESULT_COMPLETIONS), the tool writes them into the result after the check, moves the agent's working lines to their
// own file and keeps the agent's output as written ("The tool completes the result").

import { RESULT_COLS } from '$lib/ebom/ebomJoin'
import { checkEbomResult, hasResultTable } from '$lib/ebom/ebomCheck'
import { joinLines } from '$lib/ebom/ebomJoin'
import { runCli as warrantyCli } from '$lib/warranty/resultCheck'
import { runCli as leadTimeCli } from '$lib/procurement/resultCheck'
import { runCli as deliveryCli } from '$lib/delivery/resultCheck'
import { runCli as bmsCli } from '$lib/bms/resultCheck'
import { runCli as carbonCli } from '$lib/carbon/resultCheck'
import { runCli as qtoCli } from '$lib/qto/resultCheck'
import { checkRuleResult, dryRunSummary, runCli as ruleCli } from '$lib/rules/ruleCheck'
import { checkSourcingResult, sourcingMismatchReport, sourcingSummary, runCli as sourcingCli } from '$lib/sourcing/mbomCheck'
import { mismatchReport, verdictSummary } from '$lib/checks/engine'
import { runCli as cutSheetCli } from '$lib/checks/cutSheet'
import { runCli as d2Cli } from '$lib/checks/d2'
import { parseDocument } from '$lib/resultMarkdown'
import { cellValue, xlsxBytes, type Sheet } from '$lib/xlsx'
import type { CheckStatus, JobCheck } from '$lib/tryItOutCheck'
import { MAX_ARTIFACT_BYTES, MAX_ARTIFACT_FILES } from './artifact'
import { pushEvent, setCheck } from '../tryItOutJobs'
import { logDetail } from './redact'
import { fillMissing, addedIds, fillNote } from '$lib/rowFill'
import { rowReferenceFor } from './rowReference'
import { runCli as quoteCli, completeQuoteResult } from '$lib/procurement/quoteResult'
import { parseQuoteInput } from '$lib/procurement/quoteCompare'
import { runCli as spoolCli, completeCutResult } from '$lib/spooling/cutResult'
import { parseSegments } from '$lib/spooling/cutPlan'

export interface PostRunInput {
  /** The task text of the job. */
  task: string
  /** The uploaded file as text, or null when the job had no upload. */
  upload: string | null
  /** The agent's output files (relative path -> bytes), as they go into the artifact. */
  files: Readonly<Record<string, Uint8Array>>
}

export interface OutFile {
  name: string
  bytes: Uint8Array
}

export interface PostRunReport {
  /** File name of the report in the artifact (top level). */
  file: string
  /** Report text (Markdown). */
  text: string
  /** One line for the progress feed. */
  summary: string
  /** match: every checked cell agrees; differences: problems or mismatches; not-checked: nothing could be checked. */
  status: CheckStatus
  /** Individual findings; the first MAX_FEED_FINDINGS go to the feed, all of them are in the file. */
  findings: string[]
  /** Further files for the artifact, after the report (e.g. ebom.xlsx). */
  attachments?: OutFile[]
  /** The output file that was checked, if any (the one a gap fill completes). */
  resultFile?: string
}

export type PostRunCheck = (input: PostRunInput) => PostRunReport

/** Findings shown in the progress feed; the rest are only in the report file. */
export const MAX_FEED_FINDINGS = 5

const decoder = new TextDecoder('utf-8')
const text = (b: Uint8Array): string => decoder.decode(b)
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The output file that holds the agent's table: result.md (SKILL.md) first, then any .md or .txt that has it. */
export function findResultFile(files: Readonly<Record<string, Uint8Array>>, has: (t: string) => boolean): string | null {
  const names = Object.keys(files).sort()
  const candidates = ['result.md', ...names.filter((n) => n !== 'result.md' && /\.(md|txt)$/i.test(n))]
  for (const n of candidates) {
    const b = files[n]
    if (b && has(text(b))) return n
  }
  return null
}

/** What the main result file has instead, so a missing section can be told from a misnamed one. */
export function headingsFound(files: Readonly<Record<string, Uint8Array>>): string {
  const name = 'result.md' in files ? 'result.md' : Object.keys(files).sort().find((n) => /\.(md|txt)$/i.test(n))
  if (!name) return 'The output has no result file.'
  const hs = text(files[name]).split(/\r?\n/).map((l) => l.trim()).filter((l) => /^#{1,3}\s/.test(l)).map((l) => l.slice(0, 60))
  return hs.length ? `Headings in ${name}: ${hs.slice(0, 8).join('; ')}${hs.length > 8 ? '; ...' : ''}.` : `${name} has no headings.`
}

function reportHead(helper: string, source: string, what: string): string {
  return [
    `# ${helper} check`,
    '',
    `Written by the app after the run, not by the agent. The deterministic ${helper} helper worked out the`,
    `expected values from the input and compared them with the agent's result. No model call. Input: ${source}. ${what}`,
    '',
  ].join('\n')
}

const sourceOf = (upload: string | null) => (upload !== null ? 'the uploaded file' : 'the task text (no file was uploaded)')

// ------------------------------------------------------------------ ifc-ebom-compiler: the ebom-join check

export const EBOM_CHECK_FILE = 'ebom-join-check.md'
export const EBOM_XLSX_FILE = 'ebom.xlsx'

/** The output file that holds the class rows. */
export const findEbomResult = (files: Readonly<Record<string, Uint8Array>>): string | null => findResultFile(files, hasResultTable)

/** ebom.xlsx: E-BOM lines (from the helper's join of the agent's billed rows), class rows, review items, the check. */
export function ebomWorkbook(
  check: ReturnType<typeof checkEbomResult>,
  resultText: string,
  summary: string,
  stickM = '3',
): Uint8Array | null {
  if (!check.lines || !check.rows) return null
  const titles = check.blockTitles ?? {}
  const differs = new Set(check.diffs.map((d) => d.split(':')[0]))
  const sheets: Sheet[] = [
    {
      name: 'E-BOM',
      rows: [
        ['Block', 'Block title', 'Designation', 'Unit', 'Measured', 'Billed', 'Elements', 'Rounded up to whole sticks'],
        ...check.lines.map((l) => [
          l.block,
          titles[l.block] ?? '',
          l.designation,
          l.unit,
          cellValue(l.measured),
          cellValue(l.billed),
          l.elements,
          l.stick_rounded ? `yes (${stickM} m)` : 'no',
        ]),
      ],
    },
    {
      name: 'Class rows',
      rows: [
        [...RESULT_COLS, 'tool check'],
        ...check.rows.map((r) => [...RESULT_COLS.map((c) => cellValue(r[c] ?? '')), differs.has(r.token) ? 'differs' : 'agrees']),
      ],
    },
  ]
  if (check.repairs && check.repairs.length > 0) {
    sheets.push({
      name: 'Fact repairs',
      rows: [
        ['Token', 'Field', 'Given', 'Proposed', 'Reason', 'Tool check'],
        ...check.repairs.map(({ repair: r, problem }) => [r.token, r.field, r.given ?? '', r.value, r.reason ?? '', problem === null ? 'accepted' : `refused: ${problem}`]),
      ],
    })
  }
  if (check.afterRepairs) {
    sheets.push({
      name: 'E-BOM after repairs',
      rows: [
        ['Block', 'Block title', 'Designation', 'Unit', 'Measured', 'Billed', 'Elements', 'Rounded up to whole sticks'],
        ...joinLines(check.afterRepairs, stickM).map((l) => [
          l.block,
          titles[l.block] ?? '',
          l.designation,
          l.unit,
          cellValue(l.measured),
          cellValue(l.billed),
          l.elements,
          l.stick_rounded ? `yes (${stickM} m)` : 'no',
        ]),
      ],
    })
  }
  const review = parseDocument(resultText).find((b) => b.kind === 'table' && /review items/i.test(b.title ?? ''))
  if (review && review.kind === 'table') sheets.push({ name: 'Review items', rows: [review.header, ...review.rows.map((r) => r.map(cellValue))] })
  sheets.push({
    name: 'Check',
    rows: [
      ['Item', 'Value'],
      ['Checked by', 'ebom-join helper (deterministic, no model call)'],
      ['Result', summary],
      ['Stick length (m)', cellValue(stickM)],
      ...[...check.problems, ...check.diffs].map((f) => ['Finding', f]),
      ['Note', 'Draft for estimator review. E-BOM lines are joined by the tool from the agent\'s billed rows.'],
    ],
  })
  return xlsxBytes(sheets)
}

export const ebomJoinCheck: PostRunCheck = ({ task, upload, files }) => {
  const head = (what: string) => reportHead('ebom-join', sourceOf(upload), what)
  const resultFile = findEbomResult(files)
  if (resultFile === null) {
    return {
      file: EBOM_CHECK_FILE,
      text: `${head('Result checked: none.')}\nThe output has no \`## E-BOM class rows\` table, so nothing was checked.\n`,
      summary: 'helper check: no E-BOM class rows table in the output, nothing checked',
      status: 'not-checked',
      findings: [],
    }
  }
  const resultText = text(files[resultFile])
  const r = checkEbomResult(upload ?? task, resultText)
  const body = `${head(`Result checked: ${resultFile}.`)}\n${r.out}\n`
  if (r.code === 2) {
    return {
      file: EBOM_CHECK_FILE,
      text: body,
      summary: `helper check: could not read the input or result (${r.out.replace(/^error: /, '').slice(0, 200)})`,
      status: 'not-checked',
      findings: [],
      resultFile,
    }
  }
  const repairs = r.repairs ?? []
  const refused = repairs.filter((x) => x.problem !== null).length
  const contract = r.problems.length - refused
  let summary: string
  if (r.code === 0) summary = 'helper check: the class rows match the ebom-join helper on every cell'
  else {
    const parts = [
      contract ? plural(contract, 'contract problem') : '',
      r.diffs.length ? `${plural(r.diffs.length, 'mismatch', 'mismatches')} with the ebom-join helper` : '',
      refused ? plural(refused, 'refused fact repair') : '',
    ].filter(Boolean)
    summary = `helper check: ${parts.join(', ')} (details in ${EBOM_CHECK_FILE})`
  }
  if (repairs.length) summary += `; ${plural(repairs.length, 'fact repair')} proposed, ${repairs.length - refused} accepted and applied by the tool`
  const xlsx = ebomWorkbook(r, resultText, summary.replace(/^helper check: /, ''))
  return {
    file: EBOM_CHECK_FILE,
    text: body,
    summary,
    status: r.code === 0 ? 'match' : 'differences',
    findings: [...r.problems, ...r.diffs],
    attachments: xlsx ? [{ name: EBOM_XLSX_FILE, bytes: xlsx }] : [],
    resultFile,
  }
}

// ------------------------------------------------------------------ the six agents with a table helper

/** A helper's runCli: input = the upload (or, without one, the task text); task = the task text. */
type HelperCli = (input: string, result?: string, task?: string) => { code: number; out: string }

export interface HelperCheckSpec {
  /** Helper name, as the CLI in scripts/ (e.g. warranty-status); the report is `<helper>-check.md`. */
  helper: string
  /** The result section the helper compares (e.g. "Warranty register check"). */
  section: string
  runCli: HelperCli
  /** Summary when everything matches (default: "the <section> table matches the <helper> helper on every cell"). */
  matchSummary?: (input: string, result: string, task: string) => string
  /** The mismatches as Markdown for the report (e.g. a table, tool value ✓ and agent value ✗), in place of the list. */
  mismatchReport?: (input: string, result: string, task: string) => string | null
}

const MISMATCH_HEAD = /^MISMATCHES \((\d+)\)$/

/** A post-run check from a helper CLI's runCli (code 0 match, 1 mismatches listed after MISMATCHES (n), 2 bad input). */
export function helperCheck(spec: HelperCheckSpec): PostRunCheck {
  const file = `${spec.helper}-check.md`
  const heading = new RegExp(`^##\\s*${spec.section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i')
  const has = (t: string) => t.split(/\r?\n/).some((l) => heading.test(l.trim()))
  return ({ task, upload, files }) => {
    const head = (what: string) => reportHead(spec.helper, sourceOf(upload), what)
    const resultFile = findResultFile(files, has)
    if (resultFile === null) {
      const found = headingsFound(files)
      return {
        file,
        text: `${head('Result checked: none.')}\nThe output has no \`## ${spec.section}\` table, so nothing was checked. ${found}\n`,
        summary: `helper check: no ${spec.section} table in the output, nothing checked (${found.replace(/\.$/, '')})`,
        status: 'not-checked',
        findings: [],
      }
    }
    const input = upload ?? task
    const resultText = text(files[resultFile])
    const r = spec.runCli(input, resultText, task)
    const fenced = '```text\n' + r.out.replace(/```/g, "'''") + '\n```'
    if (r.code === 2) {
      return {
        file,
        text: `${head(`Result checked: ${resultFile}.`)}\n${fenced}\n`,
        summary: `helper check: could not read the input or result (${r.out.replace(/^error: /, '').slice(0, 200)})`,
        status: 'not-checked',
        findings: [],
        resultFile,
      }
    }
    const lines = r.out.split('\n')
    // Exactly the n lines the header announces: a helper may print more (a dry run, a table) after them.
    const at = lines.findIndex((l) => MISMATCH_HEAD.test(l.trim()))
    const n = at >= 0 ? Number(MISMATCH_HEAD.exec(lines[at].trim())![1]) : 0
    const diffs = r.code === 1 && at >= 0 ? lines.slice(at + 1, at + 1 + n).filter((l) => l.trim() !== '') : []
    const summary =
      r.code === 0
        ? `helper check: ${spec.matchSummary ? spec.matchSummary(input, resultText, task) : `the ${spec.section} table matches the ${spec.helper} helper on every cell`}`
        : `helper check: ${plural(diffs.length, 'mismatch', 'mismatches')} with the ${spec.helper} helper (details in ${file})`
    const custom = diffs.length && spec.mismatchReport ? spec.mismatchReport(input, resultText, task) : null
    const listed = custom ? `${custom}\n\n` : diffs.length ? `## Mismatches\n${diffs.map((d) => `- ${d}`).join('\n')}\n\n` : ''
    return {
      file,
      text: `${head(`Result checked: ${resultFile}.`)}\n${summary.replace(/^helper check: /, 'Result: ')}\n\n${listed}## Helper output\n${fenced}\n`,
      summary,
      status: r.code === 0 ? 'match' : 'differences',
      findings: diffs,
      resultFile,
    }
  }
}

export const HELPER_CHECKS: ReadonlyArray<[string, HelperCheckSpec]> = [
  ['warranty-register-check', { helper: 'warranty-status', section: 'Warranty register check', runCli: warrantyCli }],
  ['procurement-lead-time-check', { helper: 'procurement-lead-time', section: 'Lead time check', runCli: leadTimeCli }],
  ['material-delivery-check', { helper: 'delivery-check', section: 'Delivery check', runCli: deliveryCli }],
  ['bms-digital-twin', { helper: 'bms-point-status', section: 'Point mapping', runCli: bmsCli }],
  ['carbon-epd-enrichment', { helper: 'carbon-lifecycle', section: 'Per-product rows', runCli: (i, r) => carbonCli(i, r) }],
  ['qto-normalization', { helper: 'qto-group-totals', section: 'Normalised rows', runCli: qtoCli }],
  [
    'scope-rule-drafter',
    {
      helper: 'rule-check',
      section: 'Sentence mapping',
      runCli: ruleCli,
      matchSummary: (input, result, task) => dryRunSummary(checkRuleResult(input, result, task).dryRun),
    },
  ],
  [
    'product-sourcing-mbom',
    {
      helper: 'sourcing-match',
      section: 'Per-line rows',
      runCli: (input, result) => sourcingCli(input, result),
      matchSummary: (input, result) => sourcingSummary(checkSourcingResult(input, result).results),
      mismatchReport: (input, result) => sourcingMismatchReport(checkSourcingResult(input, result)),
    },
  ],
  // The check-line agents on the shared engine (src/lib/checks, docs/check-engine.md).
  [
    'cut-sheet-qa',
    {
      helper: 'cut-sheet-check',
      section: 'Requirement rows',
      runCli: (input, result) => cutSheetCli(input, result),
      matchSummary: (input, result) => verdictSummary('cut-sheet-check', cutSheetCli(input, result).records),
      mismatchReport: (input, result) => mismatchReport(cutSheetCli(input, result)),
    },
  ],
  [
    'd2-code-validation',
    {
      helper: 'd2-check',
      section: 'Requirement rows',
      runCli: (input, result) => d2Cli(input, result),
      matchSummary: (input, result) => verdictSummary('d2-check', d2Cli(input, result).records),
      mismatchReport: (input, result) => mismatchReport(d2Cli(input, result)),
    },
  ],
  // Agents whose skill leaves the numbers to a tool: checked here, completed by RESULT_COMPLETIONS.
  [
    'quote-comparison',
    {
      helper: 'quote-compare',
      section: 'Per-line comparison',
      runCli: (input, result) => quoteCli(input, result),
      matchSummary: () => 'the quote basis and the per-line comparison match the quote-compare helper on every cell',
    },
  ],
  [
    'spooling-and-cutting',
    {
      helper: 'spool-cut-plan',
      section: 'Cut list',
      runCli: (input, result) => spoolCli(input, result),
      matchSummary: () => 'the cut list, spool groups and cut groups match the spool-cut-plan helper on every cell',
    },
  ],
]

// ------------------------------------------------------------------ the tool completes the result

/** What a completion did: the completed result, the agent's working lines it moved out (if any), and what it changed. */
export interface Completion {
  text: string
  working: string | null
  changes: string[]
}

/** input = the upload (or, without one, the task text). Null when there is nothing to complete. May throw on bad input. */
export type ResultCompletion = (input: string, result: string, task: string) => Completion | null

/**
 * slug -> completion. The skill leaves these numbers as `to compute (tool)`; the tool works them out from the input
 * (never from the agent's copy) and writes them into the result, so the result is whole without the agent calculating.
 */
export const RESULT_COMPLETIONS: ReadonlyMap<string, ResultCompletion> = new Map<string, ResultCompletion>([
  ['quote-comparison', (input, result) => completeQuoteResult(parseQuoteInput(input), result)],
  ['spooling-and-cutting', (input, result) => completeCutResult(parseSegments(input), result)],
])

/** Where the agent's working lines go when the tool moves them out of the result: result.md -> result.working.md. */
export function workingName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? `${name.slice(0, dot)}.working${name.slice(dot)}` : `${name}.working`
}

/** The plain line at the top of a completed result. */
export function completionNote(changes: string[], workingFile: string | null, agentFile: string): string {
  const moved = workingFile ? ` The agent's working lines are in ${workingFile}.` : ''
  return `Completed by the tool: ${changes.join(' and ')}.${moved} The agent's output as it wrote it is ${agentFile}.`
}

// ------------------------------------------------------------------ registry and runner

/** slug -> check. A Map, so a slug such as "constructor" never reaches an Object prototype member. */
export const POST_RUN_CHECKS: ReadonlyMap<string, PostRunCheck> = new Map<string, PostRunCheck>([
  ['ifc-ebom-compiler', ebomJoinCheck],
  ...HELPER_CHECKS.map(([slug, spec]): [string, PostRunCheck] => [slug, helperCheck(spec)]),
])

export interface PostRunResult {
  /**
   * Files to add to the artifact (the report first), possibly none. With a gap fill also the completed result file,
   * which replaces the agent's, and the agent's output as written (GapFill).
   */
  files: OutFile[]
  /** Progress feed lines, in order. */
  events: string[]
  /** The check status for the job, or null when the agent has no check. */
  check: JobCheck | null
}

/** The name the agent's own output keeps when the tool completes it: result.md -> result.agent.md. */
export function agentCopyName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? `${name.slice(0, dot)}.agent${name.slice(dot)}` : `${name}.agent`
}

export interface GapFill {
  /** The result file, completed. */
  file: string
  text: string
  /** Where the agent's output as written is kept. */
  agentFile: string
  /** The items the tool added, in input order. */
  ids: string[]
}

/**
 * The check again on the result completed with the tool's own lines for the items the agent left out
 * (src/lib/rowFill.ts). Null unless that check passes on every cell: a fill never hides a wrong row, and a result
 * with other problems stays exactly as the agent wrote it.
 */
export function tryGapFill(
  slug: string,
  input: PostRunInput,
  report: PostRunReport,
  check: PostRunCheck,
): { report: PostRunReport; fill: GapFill } | null {
  if (report.status === 'match' || !report.resultFile || !Object.hasOwn(input.files, report.resultFile)) return null
  const ref = rowReferenceFor(slug, input.upload ?? input.task, input.task)
  if (!ref || !ref.reference) return null
  const filled = fillMissing(text(input.files[report.resultFile]), ref)
  const ids = addedIds(filled, ref)
  if (!ids.length) return null
  const agentFile = agentCopyName(report.resultFile)
  if (Object.hasOwn(input.files, agentFile)) return null
  const completed = `${fillNote(ids, agentFile)}\n\n${filled.text}`
  const again = check({ ...input, files: { ...input.files, [report.resultFile]: new TextEncoder().encode(completed) } })
  if (again.status !== 'match') return null
  return { report: again, fill: { file: report.resultFile, text: completed, agentFile, ids } }
}

/** The report of a completed result: the passing check, then what was added, then the check of the agent's output. */
function filledReport(before: PostRunReport, after: PostRunReport, fill: GapFill): PostRunReport {
  const items = fill.ids.join(', ')
  const asWritten = before.text.replace(/^# .*$/m, `## The check of the agent's output as written (${fill.agentFile})`)
  return {
    ...after,
    text: [
      after.text.trimEnd(),
      '',
      '## Rows the agent left out',
      `The agent's result left out ${plural(fill.ids.length, 'item')}: ${items}. The tool added the lines for ${fill.ids.length === 1 ? 'it' : 'them'}`,
      `from its own values, in input order, and the check above was run on the completed result (${fill.file}). The`,
      `result says so at the top. The agent's output as it wrote it is ${fill.agentFile}.`,
      '',
      asWritten.trimEnd(),
      '',
    ].join('\n'),
    summary: `${after.summary}, after the tool added the ${plural(fill.ids.length, 'item')} the agent left out (${items})`,
    findings: [],
  }
}

/** Runs the slug's check, if any. Pure apart from logging; never throws. */
export function runPostRunCheck(
  slug: string,
  input: PostRunInput,
  checks: ReadonlyMap<string, PostRunCheck> = POST_RUN_CHECKS,
  completions: ReadonlyMap<string, ResultCompletion> = RESULT_COMPLETIONS,
): PostRunResult {
  const check = checks.get(slug)
  if (!check) return { files: [], events: [], check: null }
  let report: PostRunReport
  try {
    report = check(input)
  } catch (err) {
    logDetail(`post-run check for ${slug} failed:`, err)
    return {
      files: [],
      events: ['helper check failed to run; the result is unchecked'],
      check: { status: 'not-checked', summary: 'the check failed to run; the result is unchecked', file: null },
    }
  }

  const names = Object.keys(input.files)
  let count = names.length
  let total = names.reduce((n, k) => n + input.files[k].byteLength, 0)
  const files: OutFile[] = []
  const fillFiles: OutFile[] = []
  const fillEvents: string[] = []
  // Items the agent left out: completed from the tool's own lines when that makes the check pass.
  try {
    const f = tryGapFill(slug, input, report, check)
    if (f) {
      const bytes = new TextEncoder().encode(f.fill.text)
      const kept = input.files[f.fill.file]
      // The agent's file moves to its copy (same bytes) and the completed one takes its name: one file and its bytes more.
      if (count + 1 > MAX_ARTIFACT_FILES || total + bytes.byteLength > MAX_ARTIFACT_BYTES) {
        fillEvents.push(`the agent left out ${f.fill.ids.join(', ')}; not completed by the tool: the output is at the artifact limit`)
      } else {
        report = filledReport(report, f.report, f.fill)
        fillFiles.push({ name: f.fill.file, bytes }, { name: f.fill.agentFile, bytes: kept })
        count += 1
        total += bytes.byteLength
        fillEvents.push(`  the agent left out ${f.fill.ids.join(', ')}; the tool added the lines from its own values (the agent's output as written: ${f.fill.agentFile})`)
      }
    }
  } catch (err) {
    logDetail(`gap fill for ${slug} failed:`, err)
  }

  // Numbers the skill leaves to the tool: written into the result (after any gap fill), the working lines moved out.
  const complete = completions.get(slug)
  const resultName = report.resultFile
  if (complete && resultName && Object.hasOwn(input.files, resultName)) {
    try {
      const filled = fillFiles.find((f) => f.name === resultName)
      const current = filled ? text(filled.bytes) : text(input.files[resultName])
      const c = complete(input.upload ?? input.task, current, input.task)
      if (c) {
        const agentFile = agentCopyName(resultName)
        const workingFile = c.working ? workingName(resultName) : null
        const taken = [agentFile, ...(workingFile ? [workingFile] : [])].find((n) => Object.hasOwn(input.files, n) && !fillFiles.some((f) => f.name === n))
        const completed = new TextEncoder().encode(`${completionNote(c.changes, workingFile, agentFile)}\n\n${c.text}`)
        const working = c.working ? new TextEncoder().encode(`${c.working}\n`) : null
        const extraFiles = (filled ? 0 : 1) + (working ? 1 : 0)
        const extraBytes = completed.byteLength + (working?.byteLength ?? 0) - (filled ? filled.bytes.byteLength : 0)
        if (taken) {
          fillEvents.push(`the tool did not complete the result: the output already has a file named ${taken}`)
        } else if (count + extraFiles > MAX_ARTIFACT_FILES || total + extraBytes > MAX_ARTIFACT_BYTES) {
          fillEvents.push('the tool did not complete the result: the output is at the artifact limit')
        } else {
          if (filled) filled.bytes = completed
          else fillFiles.push({ name: resultName, bytes: completed }, { name: agentFile, bytes: input.files[resultName] })
          if (working && workingFile) fillFiles.push({ name: workingFile, bytes: working })
          count += extraFiles
          total += extraBytes
          report = {
            ...report,
            text: [
              report.text.trimEnd(),
              '',
              '## Completed by the tool',
              `The tool wrote ${c.changes.join(' and ')} into ${resultName}, worked out from the input with its own code (the agent does not calculate).`,
              ...(workingFile ? [`The agent's working lines were moved to ${workingFile}.`] : []),
              `The agent's output as it wrote it is ${agentFile}; the check above is of that output.`,
              '',
            ].join('\n'),
          }
          fillEvents.push(`  the tool filled in ${c.changes.join(' and ')}${workingFile ? `; the agent's working lines are in ${workingFile}` : ''} (the agent's output as written: ${agentFile})`)
        }
      }
    } catch (err) {
      logDetail(`completion for ${slug} failed:`, err)
      fillEvents.push('the tool could not complete the result: it could not read the input')
    }
  }

  const events = [report.summary, ...fillEvents]
  for (const f of report.findings.slice(0, MAX_FEED_FINDINGS)) events.push(`  ${f}`)
  if (report.findings.length > MAX_FEED_FINDINGS) {
    events.push(`  … and ${report.findings.length - MAX_FEED_FINDINGS} more in ${report.file}`)
  }

  const wanted: OutFile[] = [{ name: report.file, bytes: new TextEncoder().encode(report.text) }, ...(report.attachments ?? [])]
  for (const f of wanted) {
    let skip: string | null = null
    if (Object.hasOwn(input.files, f.name) || fillFiles.some((x) => x.name === f.name)) skip = `the output already has a file named ${f.name}`
    else if (count + 1 > MAX_ARTIFACT_FILES) skip = `the output already has ${count} files`
    else if (total + f.bytes.byteLength > MAX_ARTIFACT_BYTES) skip = 'the output is at the artifact size limit'
    if (skip) {
      events.push(`helper check ${f === wanted[0] ? 'report' : `file ${f.name}`} not added to the download: ${skip}`)
      continue
    }
    files.push(f)
    count += 1
    total += f.bytes.byteLength
  }
  const reportAdded = files.some((f) => f.name === report.file)
  return {
    files: [...files, ...fillFiles],
    events,
    check: { status: report.status, summary: report.summary.replace(/^helper check: /, ''), file: reportAdded ? report.file : null },
  }
}

/** runPostRunCheck plus the feed lines and the check status for the job. Never throws. */
export function applyPostRunCheck(jobId: string, slug: string, input: PostRunInput): OutFile[] {
  try {
    const r = runPostRunCheck(slug, input)
    for (const e of r.events) pushEvent(jobId, e)
    if (r.check) setCheck(jobId, r.check)
    return r.files
  } catch (err) {
    logDetail(`post-run check for job ${jobId} failed:`, err)
    return []
  }
}
