# Agent packs: handing over a new agent in one folder

An agent pack is everything the library needs to list an agent in the catalog and run it in Try It Out, in one folder of three files. The author writes the pack; the maintainer adds it with one command. Nobody edits the library's shared lists or tables by hand.

A pack agent is a model-only agent: the AI model does the whole step, following the skill, and a person reviews the draft. An agent that needs a tool to calculate or check its output (dates, sums, joins, a cell-by-cell check) is developer work: see [adding-an-agent.md](adding-an-agent.md), section 4.

## For the author

### The folder

| File | What it is |
|---|---|
| `agent.yaml` | The catalog text in plain words: name, summary, stage, purpose, inputs, outputs, assumptions, gaps, the example task and the flowchart steps. |
| `SKILL.md` | The instructions the model follows: what it reads, the steps, the output format and the closing "Draft for ... review." line. |
| `sample-<name>.txt` | One synthetic example input. Its first line says that it is invented, for example `# SYNTHETIC SAMPLE - invented data.` It holds at least one table (CSV rows under a `## ` heading). |

Nothing else goes in the folder. Do not include a result: the library records it itself (see "For the maintainer").

Start from the working example in [templates/agent-pack/](templates/agent-pack/): copy the folder, then replace the text. Every field is explained in its `agent.yaml`.

### The rules

- **Invented data only.** No customer, project, consortium or personal data in any of the three files. Workers, companies, products and ids in the sample are made up.
- **The skill name is the slug.** The slug is made from `name` in `agent.yaml` (lowercase, words joined by hyphens: "Toolbox Talk Attendance Check" gives `toolbox-talk-attendance-check`). The first lines of `SKILL.md` must carry it: `name: <slug>`, and a one-line `description`.
- **The skill reads `input/task.txt` and `input/upload.txt` as data and writes `output/result.md`.** Copy the "Inputs and outputs" paragraph of the template.
- **The result has a table** (rows with `|` between the cells), so the result view can show it as one and offer the Excel download.
- **The result ends with a "Draft for ... review." line.** Every output of the library is a draft for a person to review.
- **Short text in the flowchart.** 2 to 4 steps, each one line of about 80 characters at most.
- **Each file is at most 200 KB.** About 6 to 10 rows per run is what the model handles reliably; say in `gaps` that bigger inputs must be batched.

### Check the pack

With a copy of the library and Node.js installed:

```bash
npm install
npm run agent:check -- path/to/your-pack
```

It reports every problem with the file and field, and ends with `agent pack ready` when the pack can be added. It writes nothing. Then send the folder to the maintainer.

## For the maintainer

### One-time setup

Create the confidential-word list `.confidential-words` in the repository root: one word or name per line, lines starting with `#` are notes. It is git-ignored and never in the image; keep it local. `CONFIDENTIAL_WORDS_FILE=<path>` points to a list elsewhere. `agent:add` and `agent:record` refuse to run without it. `agent:check` runs the scan too when the list is there, and says so when it is not.

### Add the agent

Keep received packs outside the repository, or in `agent-packs/` (git-ignored).

```bash
npm run agent:add -- path/to/pack
```

It runs every check of `agent:check` plus the word scan, and writes nothing if any fails. When all pass, it writes:

| File | What |
|---|---|
| `data/agents/<slug>.yaml` | The catalog entry. Fixed parts are filled in: id, `draft_for_review`, synthetic `sample_data`, the input box, the model block (`gpt-4.1-mini`, 0.2) with its note, the placeholder tool, `human_in_the_loop`, and a system prompt from the purpose unless the pack gives `system_prompt`. |
| `data/tryitout-prompts/<slug>/` | `SKILL.md` and the sample as received, `example.yaml` (task and file) and `flow.yaml` (the flowchart text, no tool steps). |
| `docs/consortium-agents-inventory.md` | A row in the section "Agents added with an agent pack". |
| `docs/consortium-agents-gaps.md` | One `G-` row per gap, with the next free ids. |
| `scripts/__golden__/flag-off.json` | Regenerated (the catalog snapshot that the flag tests compare). `--no-golden` skips it; it then prints the command. |

There is no list of runnable agents to edit: every prompt folder with a `SKILL.md` is runnable (`npm run tryout:configure`, part of `dev` and `build`), and the decoupling gate scans every such folder too.

It refuses a name that is already taken. To replace an agent that was added from a pack, run it again with `--update`. Its inventory row is replaced in place. Its gap rows keep their ids, and a gap that is no longer in the pack is marked `closed`, so ids are never reused. It keeps the saved result only when the skill, the task and the sample are all unchanged; otherwise it removes the result and says to record it again. An entry written by hand is never overwritten.

### Record the example result

The saved result is one real run of the model on the unchanged example, shown as it came out. It needs the app running locally with the model key in `.env`:

```bash
AUTH_ENABLED=false npm run dev                # restart, so the new agent is ingested and runnable
npm run agent:record -- <slug>                # in a second terminal
```

`agent:record` sends the example task and sample once with the shortcut off (`model=always`), as `scripts/tryout-run.ts` does. The cost is logged in `.planning/spend-log.md`, under its 10 USD cap. It saves `result.md` as `example-result.md` and adds `result` and the label to `example.yaml`: "A recorded run of the AI model (gpt-4.1-mini, <date>) on this example input, shown as it came out. Not checked by a tool." It refuses to save a result that has no table or that hits the word list. `--replace` records over an existing result. `--base-url` sets the app's address if it is not `http://localhost:5173`.

**Read the result against the skill before committing it.** It is shown on the agent page, and an unchanged example is answered from it without a model call ([tryitout-saved-example.md](tryitout-saved-example.md)). If it is wrong, fix the skill or the sample in the pack, run `agent:add -- <pack> --update` and record again.

### Check, commit and release

```bash
npm run check                         # after the app has ingested the agent (step above)
bash scripts/check-ddc-decoupling.sh
```

Some tests read the local catalog (`db/catalog.db`), so run `npm run check` after `npm run dev` (or `npm run ingest`) has picked up the new agent.

Commit the files `agent:add` and `agent:record` listed, including `.planning/spend-log.md`. Release as usual: a signed tag, and the image is rebuilt ([deploy-runbook.md](deploy-runbook.md)). The new agent appears after that deploy.

### What stays developer work

- Tool steps: a helper before or after the model, the post-run check, row references, skill-download helpers ([adding-an-agent.md](adding-an-agent.md), section 4).
- An agent based on a DDC skill: it needs `metadata.attribution`, a row in [third-party-notices.md](third-party-notices.md) and usually an alignment spec. Add it by hand.
- A smoke profile and the LLM judge for live runs ([tryitout-live-run.md](tryitout-live-run.md)).
- Pipelines ([pipelines.md](pipelines.md)).
