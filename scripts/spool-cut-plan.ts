// Prints the tool's cut list, spool groups, cut groups with stock pieces and the cut plan per stock piece of the
// spooling-and-cutting agent (src/lib/spooling/cutPlan.ts: first-fit decreasing per dn and material, no saw-cut allowance).
// With a second argument (a result.md) it checks the result's Cut list, Spool groups and Cut groups cell by cell.
// No network, no writes.
// Usage: npx tsx scripts/spool-cut-plan.ts <segments.csv> [result.md]
// Exit codes: 0 ok (and no mismatches), 1 mismatches found, 2 usage or validation error.
import { readFileSync } from 'node:fs'
import { isMainModule } from './is-main.js'
import { runCli } from '../src/lib/spooling/cutResult.js'

export * from '../src/lib/spooling/cutResult.js'

if (isMainModule(import.meta.url, process.argv[1])) {
  const [inFile, resFile] = [process.argv[2], process.argv[3]]
  if (!inFile) {
    console.error('usage: spool-cut-plan.ts <segments.csv> [result.md]')
    process.exit(2)
  }
  let a: string
  let b: string | undefined
  try {
    a = readFileSync(inFile, 'utf8')
    b = resFile ? readFileSync(resFile, 'utf8') : undefined
  } catch (e) {
    console.error(`error: cannot read file: ${(e as Error).message}`)
    process.exit(2)
  }
  const r = runCli(a, b)
  if (r.code === 2) console.error(r.out)
  else console.log(r.out)
  process.exit(r.code)
}
