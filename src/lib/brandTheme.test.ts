// The AI Champion brand colours (src/app.css `@theme`, src/lib/a11y/contrast.ts): declared once, used by name, so dark
// mode can swap them (darkTheme.css.test.ts, contrast.dark.test.ts). A component with a fixed `[#hex]` colour would
// stay the same in dark mode, which is how the frontend refresh's links and buttons became unreadable there.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRAND_HEX, FIXED_HEX, oklchToHex } from './a11y/contrast'
import { DARK_OKLCH, DARK_SWAP, DARK_TOKENS, hexToOklch } from './a11y/contrastDark'

const css = readFileSync(join(process.cwd(), 'src/app.css'), 'utf8')

function svelteFiles(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) svelteFiles(p, out)
    else if (p.endsWith('.svelte')) out.push(p)
  }
  return out
}
const components = svelteFiles(join(process.cwd(), 'src')).map((p) => ({ file: relative(process.cwd(), p), src: readFileSync(p, 'utf8') }))
const UTIL = '(?:bg|text|border|ring|fill|stroke|from|to|via|divide|outline|decoration|accent|caret|shadow)'

describe('brand colours', () => {
  it('@theme declares exactly the brand scale and the fixed top-bar colours', () => {
    const theme = /@theme\s*\{([^}]*)\}/.exec(css)
    expect(theme).not.toBeNull()
    const vars = Object.fromEntries([...theme![1].matchAll(/--color-([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
    expect(vars).toEqual({ ...BRAND_HEX, ...FIXED_HEX })
  })

  it('the light values are the frontend refresh colours', () => {
    expect(BRAND_HEX['brand-900']).toBe('#043b54')
    expect(BRAND_HEX['brand-700']).toBe('#246078')
    expect(FIXED_HEX.header).toBe(BRAND_HEX['brand-900'])
  })

  it('every brand step is swapped in dark mode; the fixed colours are not', () => {
    for (const k of Object.keys(BRAND_HEX)) expect(DARK_SWAP[k], k).toBeDefined()
    for (const k of Object.keys(FIXED_HEX)) expect(DARK_SWAP[k], k).toBeUndefined()
  })

  it('the dark values (oklch in app.css) are exactly the brand hex colours they swap to', () => {
    for (const hex of [...Object.values(BRAND_HEX), '#1e4a5c', '#0a2634']) expect(oklchToHex(hexToOklch(hex)), hex).toBe(hex)
    expect(DARK_TOKENS['brand-700']).toBe(BRAND_HEX['brand-300'])
    expect(DARK_TOKENS['brand-900']).toBe(BRAND_HEX['brand-200'])
    expect(DARK_TOKENS['brand-50']).toBe('#0a2634')
    expect(DARK_OKLCH['brand-700']).toMatch(/^oklch\(/)
  })

  it('components use colours by name: no fixed [#hex] colour classes', () => {
    const fixed = components.flatMap(({ file, src }) => [...src.matchAll(new RegExp(`\\b${UTIL}-\\[#[0-9a-fA-F]{3,8}\\]`, 'g'))].map((m) => `${file}: ${m[0]}`))
    expect(fixed).toEqual([])
  })

  it('a named colour without a number is one of the fixed top-bar colours', () => {
    const names = new Set(Object.keys(FIXED_HEX))
    const unknown = components.flatMap(({ file, src }) =>
      [...src.matchAll(new RegExp(`\\b${UTIL}-(header(?:-[a-z]+)?|accent)\\b`, 'g'))].filter((m) => !names.has(m[1])).map((m) => `${file}: ${m[0]}`),
    )
    expect(unknown).toEqual([])
  })

  it('one accent: links, buttons and focus rings use the brand scale, not indigo or blue', () => {
    const other = components.flatMap(({ file, src }) => [...src.matchAll(new RegExp(`\\b${UTIL}-(?:indigo|blue)-\\d{2,3}\\b`, 'g'))].map((m) => `${file}: ${m[0]}`))
    expect(other).toEqual([])
    expect(css).toContain('outline: 2px solid var(--color-brand-700);')
  })
})
