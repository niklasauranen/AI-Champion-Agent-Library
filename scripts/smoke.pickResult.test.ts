// The smoke test judges the agent: when the tool completed a result (docs/tryitout-post-run-check.md, "Rows the agent
// left out"), it reads the agent's output as written, not the completed one.
import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { pickResult } from './smoke/core'

describe('pickResult', () => {
  it('prefers the agent’s own output over the completed result', () => {
    expect(pickResult('d', ['result.md', 'result.agent.md', 'warranty-status-check.md'])).toBe(join('d', 'result.agent.md'))
    expect(pickResult('d', ['result.txt', 'result.agent.txt'])).toBe(join('d', 'result.agent.txt'))
  })
  it('otherwise result.md, then result.txt, else none', () => {
    expect(pickResult('d', ['x-check.md', 'result.md'])).toBe(join('d', 'result.md'))
    expect(pickResult('d', ['result.txt'])).toBe(join('d', 'result.txt'))
    expect(pickResult('d', ['notes.md'])).toBeNull()
  })
})
