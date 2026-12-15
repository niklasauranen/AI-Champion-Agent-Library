// The flowcharts follow the site theme (docs/agent-flowcharts.md): their colours are CSS variables on named colours
// that dark mode swaps. Mermaid takes only plain colours, so it draws with stand-ins that themeSvg replaces.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ACTORS, FLOW_LINE, MERMAID_THEME_VARIABLES, PALETTE, flowMermaid, themeSvg, type AgentFlow } from './agentFlow'
import { DARK_SWAP } from './a11y/contrastDark'

const css = readFileSync(join(process.cwd(), 'src/app.css'), 'utf8')
const flowVars = Object.fromEntries([...css.matchAll(/--flow-([a-z-]+):\s*var\(--color-([a-z0-9-]+)\);/g)].map((m) => [m[1], m[2]]))
const flow: AgentFlow = { input: 'In', steps: ['One', 'Two'], output: 'Out', review: 'Engineer', toolCheck: 'checks' } as AgentFlow

describe('flowchart colours', () => {
  it('every chart colour is a --flow-* variable on a named colour that dark mode swaps', () => {
    const used = [...ACTORS.flatMap((a) => Object.values(PALETTE[a])), FLOW_LINE]
    for (const v of used) {
      const name = /^var\(--flow-([a-z-]+)\)$/.exec(v)?.[1]
      expect(name, v).toBeDefined()
      expect(flowVars[name!], v).toBeDefined()
      expect(DARK_SWAP[flowVars[name!]], `${v} -> ${flowVars[name!]}`).toBeDefined()
    }
  })

  it('Mermaid gets plain stand-in colours only, and themeSvg turns every one back into its variable', () => {
    const src = flowMermaid(flow)
    expect(src).not.toContain('var(')
    const standIns = [...new Set(src.match(/#0f00[0-9a-f]{2}/g))]
    expect(standIns.length).toBeGreaterThan(5)
    for (const v of Object.values(MERMAID_THEME_VARIABLES)) expect(v).toMatch(/^#0f00[0-9a-f]{2}$/)
    expect(themeSvg(src)).not.toMatch(/#0f00[0-9a-f]{2}/)
    expect(themeSvg(src)).toContain(`fill:${PALETTE.model.fill}`)
  })

  it("themeSvg also reads Mermaid's rgb() rewrite of a stand-in and leaves other colours alone", () => {
    const hex = MERMAID_THEME_VARIABLES.lineColor
    const n = parseInt(hex.slice(5), 16)
    expect(themeSvg(`stroke:rgb(15, 0, ${n});fill:#123456;color:rgb(15,0,${n})`)).toBe(`stroke:${FLOW_LINE};fill:#123456;color:${FLOW_LINE}`)
  })

  it('the flowchart cards use no fixed colours', () => {
    for (const f of ['src/lib/components/AgentFlowchart.svelte', 'src/lib/components/PipelineFlowchart.svelte']) {
      expect(readFileSync(join(process.cwd(), f), 'utf8'), f).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
    }
  })
})
