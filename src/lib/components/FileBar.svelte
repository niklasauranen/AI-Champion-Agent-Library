<script lang="ts">
  // A file field that shows only the attached file's name (no browser "Choose File" text). The native file input lies
  // invisibly over the bar, so a click or the keyboard still opens the file picker, and its <label for={id}> still
  // names it. Used by the Try It Out panel and the pipeline runner.
  interface Props {
    id: string
    /** The name shown in the bar; null shows the placeholder. */
    fileName: string | null
    onchange: (e: Event & { currentTarget: HTMLInputElement }) => void
    /** The native input, for resetting its value. */
    inputEl?: HTMLInputElement | null
    testid?: string
  }
  let { id, fileName, onchange, inputEl = $bindable(null), testid = 'file-name' }: Props = $props()
</script>

<div class="relative flex w-full items-center rounded border border-gray-500 bg-white px-3 py-2 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-700 has-[:disabled]:opacity-60">
  <span aria-hidden="true" data-testid={testid} class={`truncate ${fileName ? 'font-mono text-gray-900' : 'text-gray-600'}`}>{fileName ?? 'Choose a file…'}</span>
  <input {id} type="file" bind:this={inputEl} class="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" {onchange} />
</div>
