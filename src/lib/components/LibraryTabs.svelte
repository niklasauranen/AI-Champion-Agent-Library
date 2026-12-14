<script lang="ts">
  // The library's two sections as tabs under the top bar (src/lib/librarySection.ts): Agent catalog and Pipelines.
  // Links, not an ARIA tablist: each tab is its own page with its own address. The tab of the page's section is marked;
  // aria-current="page" only on the section's list itself, "true" on its sub-pages (an agent, a pipeline).
  import { LIBRARY_TABS, type LibrarySection } from '$lib/librarySection'

  let { section, pathname }: { section: LibrarySection; pathname: string } = $props()
</script>

<div class="border-b border-gray-200 bg-white" data-testid="library-tabs">
  <nav aria-label="Library sections" class="max-w-6xl mx-auto px-4 md:px-6">
    <ul class="-mb-px flex gap-6">
      {#each LIBRARY_TABS as t (t.id)}
        {@const active = t.id === section}
        <li>
          <a
            href={t.href}
            aria-current={active ? (pathname === t.href ? 'page' : 'true') : undefined}
            data-testid={`library-tab-${t.id}`}
            class={`inline-flex min-h-[44px] items-center border-b-[3px] px-1 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-indigo-600 ${active ? 'border-[#E49338] text-gray-900' : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-900'}`}
          >
            {t.label}
          </a>
        </li>
      {/each}
    </ul>
  </nav>
</div>
