import Database from 'better-sqlite3'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isMainModule } from './is-main.js'

const DB_PATH = process.env.CATALOG_DB_PATH ?? './db/catalog.db'

// Idempotent try_it_out_mode UPDATE (D-13 mechanism from scripts/ingest.test.ts). This sets ABSOLUTE values,
// never deltas, so re-running it any number of times converges on the same end state — no locking needed even if
// two runs overlap.
//
// Runnable = the agent has a skill: every data/tryitout-prompts/<slug>/ folder with a SKILL.md, in name order.
// There is no list to keep: an agent added with `npm run agent:add` (docs/agent-pack.md) is runnable on the next
// ingest. External agents (AIRO) have no prompt folder and are not touched.
export const PROMPTS_DIR = process.env.TRYITOUT_PROMPTS_DIR ?? './data/tryitout-prompts'

/** The slugs of the runnable agents: prompt folders holding a SKILL.md, sorted by name. */
export function runnableSlugs(promptsDir: string = PROMPTS_DIR): string[] {
  return readdirSync(promptsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(promptsDir, d.name, 'SKILL.md')))
    .map((d) => d.name)
    .sort()
}

export function setTryItOutMode(dbPath: string, promptsDir: string = PROMPTS_DIR): Array<{ slug: string; mode: string; changes: number }> {
  const updates = runnableSlugs(promptsDir).map((slug) => ({ slug, mode: 'runnable', url: null, taskTemplate: null }))
  const db = new Database(dbPath)
  const stmt = db.prepare(
    `UPDATE agents SET try_it_out_mode = ?, try_it_out_url = ?, try_it_out_task_template = ? WHERE slug = ?`
  )

  const results: Array<{ slug: string; mode: string; changes: number }> = []

  try {
    for (const update of updates) {
      const result = stmt.run(update.mode, update.url, update.taskTemplate, update.slug)
      if (result.changes === 0) {
        throw new Error(
          `setTryItOutMode: no row matched slug '${update.slug}' — run ingest before this script`
        )
      }
      results.push({ slug: update.slug, mode: update.mode, changes: result.changes })
    }
  } finally {
    db.close()
  }

  return results
}

const isMain = isMainModule(import.meta.url, process.argv[1])
if (isMain) {
  try {
    const results = setTryItOutMode(DB_PATH)
    for (const r of results) {
      console.log(`${r.slug} -> try_it_out_mode = '${r.mode}' (${r.changes} row updated)`)
    }
  } catch (err) {
    console.error(err)
    process.exit(1)
  }
}
