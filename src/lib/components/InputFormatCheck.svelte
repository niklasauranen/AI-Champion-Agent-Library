<script lang="ts">
  // The format check of an upload (src/lib/inputFormat.ts), shown above its table view: a green line when it matches,
  // otherwise its problems and notes by line. Used by the Try It Out panel and the pipeline runner.
  import type { InputIssue } from '$lib/inputFormat'

  interface Props {
    issues: InputIssue[]
    /** The upload was compared with an example input (not only its own rows). */
    compared: boolean
    /** The upload is shown as tables below, with the problem rows marked. */
    marked: boolean
    /** What still runs despite problems: "the agent", "the pipeline". */
    runs?: string
    testid?: string
  }
  let { issues, compared, marked, runs = 'the agent', testid = 'format-check' }: Props = $props()

  const MAX_LISTED = 10
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  let errors = $derived(issues.filter((i) => i.level === 'error').length)
  let notes = $derived(issues.length - errors)
</script>

<div
  data-testid={testid}
  class={`mt-3 rounded border p-3 text-sm ${errors ? 'border-red-200 bg-red-50 text-red-900' : notes ? 'border-yellow-200 bg-yellow-50 text-yellow-900' : 'border-green-200 bg-green-50 text-green-900'}`}
>
  {#if issues.length === 0}
    <p><span aria-hidden="true">✓</span> Format check: {compared ? 'the same sections and columns as the example input' : 'every row has as many values as its header'}.</p>
  {:else}
    <p class="font-semibold">
      <span aria-hidden="true">!</span> Format check: {[errors ? plural(errors, 'problem', 'problems') : '', notes ? plural(notes, 'note', 'notes') : ''].filter(Boolean).join(', ')}{compared ? ', compared with the example input' : ''}
    </p>
    <ul class="mt-1 ml-5 list-disc text-xs">
      {#each issues.slice(0, MAX_LISTED) as issue, k (k)}
        <li>{issue.line !== null ? `Line ${issue.line}: ` : ''}{issue.message}</li>
      {/each}
    </ul>
    {#if issues.length > MAX_LISTED}
      <p class="mt-1 text-xs">and {issues.length - MAX_LISTED} more{marked ? ', marked in the table below' : ''}.</p>
    {/if}
    {#if errors}
      <p class="mt-1 text-xs">You can still run {runs}, but it may misread these lines.</p>
    {/if}
  {/if}
</div>
