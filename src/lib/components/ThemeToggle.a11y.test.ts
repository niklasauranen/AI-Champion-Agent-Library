// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, fireEvent, screen } from '@testing-library/svelte'
import ThemeToggle from './ThemeToggle.svelte'
import { expectNoAxeViolations } from '$lib/testing/axe'

describe('ThemeToggle', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    document.cookie = 'aic_theme=; Max-Age=0; Path=/'
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is one small labelled button with an icon: the moon in the light theme', async () => {
    const { container } = render(ThemeToggle, { theme: 'light' })
    const btns = screen.getAllByRole('button')
    expect(btns).toHaveLength(1)
    expect(btns[0].getAttribute('aria-label')).toBe('Switch to dark theme')
    expect(btns[0].className).toMatch(/\bh-8 w-8\b/)
    expect(btns[0].querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    expect(btns[0].querySelector('circle')).toBeNull() // the moon
    await expectNoAxeViolations(container)
  })

  it('the sun in the dark theme', () => {
    render(ThemeToggle, { theme: 'dark' })
    const btn = screen.getByRole('button', { name: 'Switch to light theme' })
    expect(btn.querySelector('circle')).not.toBeNull()
  })

  it('a click switches the theme, stores the cookie and flips the icon', async () => {
    render(ThemeToggle, { theme: 'light' })
    await fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(document.cookie).toContain('aic_theme=dark')
    await fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(document.cookie).toContain('aic_theme=light')
  })

  it('"system" (no choice yet) follows the device setting', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-color-scheme: dark)' }))
    render(ThemeToggle, { theme: 'system' })
    expect(await screen.findByRole('button', { name: 'Switch to light theme' })).toBeTruthy()
  })
})
