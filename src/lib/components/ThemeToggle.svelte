<script lang="ts">
  import { THEMES, themeCookieString, type Theme } from '$lib/theme.js'

  let { theme: initial = 'system' }: { theme?: Theme } = $props()
  // svelte-ignore state_referenced_locally
  let current = $state<Theme>(initial)
  const labels: Record<Theme, string> = { light: 'Light', dark: 'Dark', system: 'System' }

  function choose(t: Theme) {
    current = t
    document.documentElement.setAttribute('data-theme', t)
    try {
      document.cookie = themeCookieString(t, location.protocol === 'https:')
    } catch {
      /* cookies blocked: the choice still applies for this page view */
    }
  }
</script>

<!-- Sits in the navy top bar, whose colours are the same in both themes: outlined in the bar's text colour, the chosen
     theme filled with it. -->
<div role="group" aria-label="Colour theme" class="inline-flex overflow-hidden rounded border border-header-muted" data-testid="theme-toggle">
  {#each THEMES as t (t)}
    <button
      type="button"
      aria-pressed={current === t}
      onclick={() => choose(t)}
      class="min-h-[44px] min-w-[44px] px-3 text-sm font-medium focus-visible:outline-offset-[-4px] {current === t
        ? 'bg-header-text text-header focus-visible:outline-header'
        : 'bg-header text-header-text hover:underline'}"
    >
      {labels[t]}
    </button>
  {/each}
</div>
