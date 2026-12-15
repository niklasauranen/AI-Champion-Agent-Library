<script>
  import '../app.css'
  import ThemeToggle from '$lib/components/ThemeToggle.svelte'
  import LibraryTabs from '$lib/components/LibraryTabs.svelte'
  import { page } from '$app/state'
  import { librarySection } from '$lib/librarySection'
  let { children, data } = $props()
  // The release tag (vite.config.ts / deploy.sh); empty in tests and builds without tags.
  const appVersion = import.meta.env.VITE_APP_VERSION
  // The Agent catalog / Pipelines tabs under the top bar, on the pages of either section (src/lib/librarySection.ts).
  let pathname = $derived(page.url?.pathname ?? '')
  let section = $derived(librarySection(pathname))
</script>

<div class="min-h-screen bg-white [container-type:inline-size]">
  <a
    href="#main-content"
    class="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-brand-900 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
  >
    Skip to main content
  </a>
    <header class="border-b border-header bg-header">
    <nav aria-label="Primary" class="max-w-6xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between">
      <div class="flex items-baseline gap-2">
        <a href="/catalog" class="relative text-lg font-semibold text-header-text">
          AIC Agent Library
          <span
            aria-hidden="true"
            class="absolute -bottom-1.5 left-0 h-1 w-12 rounded-full bg-accent"
          ></span>
        </a>
        {#if appVersion}
          <span class="text-xs text-header-muted" data-testid="app-version">{appVersion}</span>
        {/if}
      </div>
      <div class="flex items-center gap-4">
        {#if data.compareEnabled}
          <a href="/compare" class="text-sm font-medium text-header-text underline">Compare agents</a>
        {/if}
        {#if data.themeEnabled}
          <ThemeToggle theme={data.theme} />
        {/if}
        {#if data.user?.isAdmin}
          <a href="/admin" class="text-sm font-medium text-header-text underline" data-testid="admin-link">Admin</a>
        {/if}
        {#if data.user}
          <span class="hidden text-sm text-header-muted sm:inline">{data.user.email}</span>
          <form method="POST" action="/logout">
            <button type="submit" class="text-sm font-medium text-header-text hover:underline">Sign out</button>
          </form>
        {/if}
      </div>
    </nav>
  </header>
  {#if section}
    <LibraryTabs {section} {pathname} />
  {/if}
  <main id="main-content" tabindex="-1" class="max-w-6xl mx-auto px-4 md:px-6 py-8 focus:outline-none">
    {@render children()}
  </main>
</div>
