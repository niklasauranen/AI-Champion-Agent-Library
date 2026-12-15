// Prints the tool's quote basis, per-line comparison (flags, lowest comparable offer) and the scores, weighted totals and ranks of the quote-comparison agent
// (src/lib/procurement/quoteCompare.ts). With a second argument (a result.md) it checks the result's Quote basis and
// Per-line comparison tables cell by cell.
// No network, no writes.
// Usage: npx tsx scripts/quote-compare.ts <input.txt> [result.md]
// Exit codes: 0 ok (and no mismatches), 1 mismatches found, 2 usage or validation error.
import { readFileSync } from 'node:fs'
import { isMainModule } from './is-main.js'
import { runCli } from '../src/lib/procurement/quoteResult.js'

export * from '../src/lib/procurement/quoteResult.js'

if (isMainModule(import.meta.url, process.argv[1])) {
  const [inFile, resFile] = [process.argv[2], process.argv[3]]
  if (!inFile) {
    console.error('usage: quote-compare.ts <input.txt> [result.md]')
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
