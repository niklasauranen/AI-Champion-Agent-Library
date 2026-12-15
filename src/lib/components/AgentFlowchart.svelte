<script lang="ts">
  // "How this agent works" on an agent page (docs/agent-flowcharts.md): the agent's flow drawn with Mermaid, which is
  // loaded only in the browser and only on a page that has a flow. The same steps are always there as text (the
  // fallback when the chart cannot be drawn, and the version screen readers get). The chart's colours are theme
  // variables (PALETTE, FLOW_LINE): Mermaid writes them into the drawing as they are, so the browser resolves them
  // against the page and the chart follows the light or dark theme without being drawn again.
  import { onMount } from 'svelte'
  import { ACTORS, ACTOR_LABEL, MERMAID_THEME_VARIABLES, PALETTE, flowMermaid, flowText, themeSvg, type AgentFlow } from '$lib/agentFlow'

  let { flow, title }: { flow: AgentFlow; title: string } = $props()

  let state: 'drawing' | 'drawn' | 'failed' = $state('drawing')
  let chart: HTMLDivElement | undefined = $state()
  let lines = $derived(flowText(flow))

  onMount(() => {
    let live = true
    ;(async () => {
      try {
        const { default: mermaid } = await import('mermaid')
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', themeVariables: MERMAID_THEME_VARIABLES, fontFamily: 'inherit', flowchart: { wrappingWidth: 260, padding: 10 } })
        const out = await mermaid.render(`agent-flow-${Math.random().toString(36).slice(2, 10)}`, flowMermaid(flow))
        // Mermaid's own output (securityLevel 'strict': labels sanitised), parsed and inserted as nodes.
        const svg = new DOMParser().parseFromString(themeSvg(out.svg), 'text/html').body.querySelector('svg')
        if (!svg) throw new Error('Mermaid returned no SVG')
        if (!live || !chart) return
        chart.replaceChildren(document.importNode(svg, true))
        state = 'drawn'
      } catch (err) {
        console.warn('Flowchart not drawn:', (err as Error).message)
        if (live) state = 'failed'
      }
    })()
    return () => {
      live = false
    }
  })
</script>

<section class="mt-8" aria-labelledby="how-it-works-heading">
  <h2 id="how-it-works-heading" class="mb-1 text-lg font-semibold text-gray-900">How this agent works</h2>
  <p class="mb-3 text-sm text-gray-600">What goes in, what the AI model does, what fixed-rule tools do around it, and what you decide.</p>

  <div class="flowchart-card rounded-lg border border-gray-200 bg-white p-3 text-gray-900" hidden={state === 'failed'}>
    <ul class="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Legend">
      {#each ACTORS as a}
        <li class="flex items-center gap-1.5">
          <span class="inline-block h-3 w-4 rounded-sm border" style={`background-color:${PALETTE[a].fill};border-color:${PALETTE[a].stroke}`} aria-hidden="true"></span>{ACTOR_LABEL[a]}
        </li>
      {/each}
    </ul>
    <div
      bind:this={chart}
      class="overflow-x-auto [&_svg]:mx-auto"
      role="img"
      aria-label={`Flowchart of how ${title} works. The text version below lists the same steps.`}
      aria-busy={state === 'drawing'}
      data-testid="agent-flowchart"
    ></div>
    {#if state === 'drawing'}<p class="text-xs text-gray-500">Drawing the flowchart…</p>{/if}
  </div>

  {#if state === 'failed'}
    <ol class="list-decimal space-y-1 pl-5 text-sm text-gray-800" data-testid="agent-flow-text">
      {#each lines as l}<li><span class="text-xs text-gray-500">{ACTOR_LABEL[l.actor]}:</span> {l.text}</li>{/each}
    </ol>
  {:else}
    <details class="mt-2">
      <summary class="cursor-pointer text-sm font-medium text-brand-700">Text version</summary>
      <ol class="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-800" data-testid="agent-flow-text">
        {#each lines as l}<li><span class="text-xs text-gray-500">{ACTOR_LABEL[l.actor]}:</span> {l.text}</li>{/each}
      </ol>
    </details>
  {/if}
</section>
