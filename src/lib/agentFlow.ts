// The "How this agent works" flowchart on an agent page (docs/agent-flowcharts.md). Client-safe, pure, no I/O.
// An agent's flow is its own plain-language text (data/tryitout-prompts/<slug>/flow.yaml: input, the agent's steps,
// output, review) plus the tool steps the app really runs, taken from the code's registries by the server loader
// (src/lib/server/agentFlow.ts): a tool before the model, a tool check after it, a tool that works on the result.
// This module turns a flow into Mermaid text (drawn by src/lib/components/AgentFlowchart.svelte) and into the same
// steps as plain text (the text version under the chart).

/** Who does a step: the AI model, a deterministic tool (no AI), or a person. */
export type Actor = 'model' | 'tool' | 'person' | 'data'

export interface AgentFlow {
  /** What goes in. */
  input: string
  /** A tool that prepares the input before the model (only when the agent has one). */
  toolBefore?: string
  /** What the model does, in order (2 to 4 short steps). */
  steps: string[]
  /** A tool that checks the model's result (only when the agent has a post-run check). */
  toolCheck?: string
  /** What comes out. */
  output: string
  /** A tool that works on the result afterwards (only when the agent has a helper that is not its check). */
  toolAfter?: string
  /** Who reviews the draft and what they decide. */
  review: string
  /** Pipeline neighbours: the agent before this one and the one after, with the pipeline's title. */
  from?: { agent: string; pipeline: string }
  next?: { agent: string; pipeline: string }
}

export const ACTORS: readonly Actor[] = ['model', 'tool', 'person', 'data']

/**
 * The chart's colours by actor, also used by the legend so the two always match: CSS variables (src/app.css, `--flow-*`)
 * on the site's named colours, so the charts follow the light or dark theme without being drawn again.
 */
const flowVar = (name: string) => `var(--flow-${name})`
export const PALETTE: Record<Actor, { fill: string; stroke: string; text: string }> = {
  model: { fill: flowVar('model-fill'), stroke: flowVar('model-stroke'), text: flowVar('text') },
  tool: { fill: flowVar('tool-fill'), stroke: flowVar('tool-stroke'), text: flowVar('text') },
  person: { fill: flowVar('person-fill'), stroke: flowVar('person-stroke'), text: flowVar('text') },
  data: { fill: flowVar('data-fill'), stroke: flowVar('data-stroke'), text: flowVar('text') },
}
/** The chart's arrows and the failed-step colour. */
export const FLOW_LINE = flowVar('line')
export const FLOW_FAILED = flowVar('failed')

// Mermaid takes only plain colours (a `var(...)` breaks its parser), so the chart is drawn with stand-in colours that
// nothing else uses, and themeSvg puts each theme variable in place of its stand-in in the drawing.
const THEMED = [...new Set([...ACTORS.flatMap((a) => [PALETTE[a].fill, PALETTE[a].stroke, PALETTE[a].text]), FLOW_LINE, 'var(--color-white)'])]
const STAND_IN = new Map(THEMED.map((v, i) => [v, `#0f00${(i + 1).toString(16).padStart(2, '0')}`]))
const standIn = (v: string): string => STAND_IN.get(v)!

/** Mermaid's theme for the chart: the base theme with the arrows and text in stand-in colours. */
export const MERMAID_THEME_VARIABLES = {
  lineColor: standIn(FLOW_LINE),
  textColor: standIn(flowVar('text')),
  primaryTextColor: standIn(flowVar('text')),
  titleColor: standIn(flowVar('text')),
}

/** The drawn chart with each stand-in colour (as hex, or as Mermaid's rgb() rewrite) replaced by its theme variable. */
export function themeSvg(svg: string): string {
  const byIndex = [...STAND_IN.keys()]
  return svg
    .replace(/#0f00([0-9a-f]{2})\b/gi, (m, i) => byIndex[parseInt(i, 16) - 1] ?? m)
    .replace(/rgba?\(\s*15\s*,\s*0\s*,\s*(\d+)\s*(?:,\s*1\s*)?\)/g, (m, i) => byIndex[Number(i) - 1] ?? m)
}

export interface FlowNode {
  id: string
  actor: Actor
  text: string
}

/** The flow's steps in order, each with who does it; the agent's steps are one group (`agent`). */
export function flowNodes(f: AgentFlow): { before: FlowNode[]; agent: FlowNode[]; after: FlowNode[] } {
  const before: FlowNode[] = []
  if (f.from) before.push({ id: 'from', actor: 'data', text: `Comes from: ${f.from.agent}` })
  before.push({ id: 'in', actor: 'data', text: `In: ${f.input}` })
  if (f.toolBefore) before.push({ id: 'pre', actor: 'tool', text: `Tool: ${f.toolBefore}` })
  const agent = f.steps.map((s, i) => ({ id: `s${i + 1}`, actor: 'model' as const, text: `${i + 1}. ${s}` }))
  const after: FlowNode[] = []
  if (f.toolCheck) after.push({ id: 'chk', actor: 'tool', text: `Tool check: ${f.toolCheck}` })
  after.push({ id: 'out', actor: 'data', text: `Out (draft): ${f.output}` })
  if (f.toolAfter) after.push({ id: 'post', actor: 'tool', text: `Tool: ${f.toolAfter}` })
  after.push({ id: 'rev', actor: 'person', text: `Review: ${f.review}` })
  if (f.next) after.push({ id: 'next', actor: 'data', text: `Goes on to: ${f.next.agent}` })
  return { before, agent, after }
}

/** A Mermaid label: in quotes, with the characters Mermaid reads specially written as entities. */
export const mermaidLabel = (s: string): string =>
  `"${s.replace(/&/g, '#amp;').replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/>/g, '#gt;').replace(/[\r\n]+/g, ' ')}"`

const SHAPE: Record<Actor, (id: string, label: string) => string> = {
  data: (id, l) => `${id}(${l})`,
  tool: (id, l) => `${id}[[${l}]]`,
  model: (id, l) => `${id}[${l}]`,
  person: (id, l) => `${id}([${l}])`,
}

/** The flowchart as Mermaid text: top to bottom, the model's steps side by side in one box, one class per actor. */
export function flowMermaid(f: AgentFlow): string {
  const { before, agent, after } = flowNodes(f)
  const node = (n: FlowNode) => `  ${SHAPE[n.actor](n.id, mermaidLabel(n.text))}`
  const lines = ['flowchart TD', ...before.map(node), `  subgraph agent[${mermaidLabel('AI agent (language model)')}]`, '    direction LR', ...agent.map((n) => `  ${node(n)}`), '  end', ...after.map(node)]
  const chain = (ids: string[]) => ids.slice(1).map((id, i) => `  ${ids[i]} ${id === 'next' || ids[i] === 'from' ? '-.->' : '-->'} ${id}`)
  lines.push(...chain(before.map((n) => n.id)), `  ${before[before.length - 1].id} --> agent`, ...chain(agent.map((n) => n.id)), `  agent --> ${after[0].id}`, ...chain(after.map((n) => n.id)))
  lines.push(...ACTORS.map((a) => `  classDef ${a} fill:${standIn(PALETTE[a].fill)},stroke:${standIn(PALETTE[a].stroke)},color:${standIn(PALETTE[a].text)}`))
  for (const a of ACTORS) {
    const ids = [...before, ...agent, ...after].filter((n) => n.actor === a).map((n) => n.id)
    if (ids.length) lines.push(`  class ${ids.join(',')} ${a}`)
  }
  lines.push(`  style agent fill:${standIn('var(--color-white)')},stroke:${standIn(PALETTE.model.stroke)},stroke-dasharray:4 3`)
  return lines.join('\n')
}

/** The same flow as plain text lines, for the text version and screen readers (with the pipeline's name). */
export function flowText(f: AgentFlow): { actor: Actor; text: string }[] {
  const { before, agent, after } = flowNodes(f)
  const named = (n: FlowNode): FlowNode =>
    n.id === 'from' && f.from ? { ...n, text: `${n.text} (pipeline “${f.from.pipeline}”)` } : n.id === 'next' && f.next ? { ...n, text: `${n.text} (pipeline “${f.next.pipeline}”)` } : n
  return [...before.map(named), ...agent.map((n) => ({ ...n, text: `AI agent, step ${n.text}` })), ...after.map(named)].map(({ actor, text }) => ({ actor, text }))
}

export const ACTOR_LABEL: Record<Actor, string> = {
  model: 'AI model',
  tool: 'Tool (fixed rules, no AI)',
  person: 'You (a person)',
  data: 'Input or output',
}
