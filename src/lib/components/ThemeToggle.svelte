<script lang="ts">
  import { untrack } from 'svelte'
  import { themeCookieString, type Theme } from '$lib/theme.js'

  // A small sun/moon button at the end of the top bar (UI_DARK_MODE). It shows what a click switches to: a moon in the
  // light theme, a sun in the dark one. Light is the basic theme: the page is light until the visitor picks dark here,
  // whatever the device setting is, and the choice is kept in a cookie.
  let { theme: initial = 'light' }: { theme?: Theme } = $props()
  let dark = $state(untrack(() => initial) === 'dark')

  function toggle() {
    dark = !dark
    const t: Theme = dark ? 'dark' : 'light'
    document.documentElement.setAttribute('data-theme', t)
    try {
      document.cookie = themeCookieString(t, location.protocol === 'https:')
    } catch {
      /* cookies blocked: the choice still applies for this page view */
    }
  }
  let label = $derived(dark ? 'Switch to light theme' : 'Switch to dark theme')
</script>

<button
  type="button"
  onclick={toggle}
  aria-label={label}
  title={label}
  data-testid="theme-toggle"
  class="inline-flex h-8 w-8 items-center justify-center rounded text-header-muted hover:text-header-text"
>
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    {#if dark}
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    {:else}
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    {/if}
  </svg>
</button>
