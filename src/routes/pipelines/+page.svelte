<script lang="ts">
  let { data } = $props()
</script>

<svelte:head>
  <title>Pipelines — AIC Agent Library</title>
</svelte:head>

<h1 class="text-3xl font-semibold text-gray-900">Pipelines</h1>
<p class="mt-2 mb-6 max-w-3xl text-gray-600">
  Agents that run one after the other on one page, with a tool between each pair and your approval at each hand-over.
</p>

{#if data.pipelines.length === 0}
  <p class="text-gray-600">No pipelines yet.</p>
{:else}
  <!-- Cards in the agent catalog's style (AgentCard.svelte), so the two tabs read as equals. Like an agent card, the
       whole card opens the pipeline: the "Open pipeline" link's ::after covers it (one link, no nested interactive
       elements); the step links sit above it (relative z-10) and keep opening their agents. -->
  <ul class="grid grid-cols-1 gap-6 md:grid-cols-2">
    {#each data.pipelines as p (p.slug)}
      <li class="relative flex h-full flex-col rounded-xl border border-gray-200 bg-white p-6 shadow-sm transition-shadow motion-reduce:transition-none hover:shadow-md" data-testid="pipeline-card">
        <div class="mb-2 flex items-start justify-between gap-2">
          <h2 class="text-lg font-semibold leading-snug text-gray-900">{p.title}</h2>
          <span class="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{p.steps.length} agents</span>
        </div>
        <p class="text-sm text-gray-600">{p.summary}</p>
        <ol class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-700" aria-label={`Steps of ${p.title}`}>
          {#each p.steps as s, i (s.slug)}
            <li>
              {#if i > 0}<span aria-hidden="true" class="mr-2 text-gray-500">→</span>{/if}{i + 1}.
              <a href={`/agents/${s.slug}`} class="relative z-10 font-medium text-brand-700 hover:underline">{s.title}</a>
            </li>
          {/each}
        </ol>
        <div class="mt-auto pt-5">
          <a
            href={`/pipelines/${p.slug}`}
            class="inline-flex rounded-lg bg-brand-900 px-3 py-2 text-sm font-medium text-white after:absolute after:inset-0 after:rounded-xl hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            aria-label={`Open pipeline: ${p.title}`}
          >
            Open pipeline
          </a>
        </div>
      </li>
    {/each}
  </ul>
{/if}
