// The request hook marks a signed-in user as admin when their email is in AUTH_ADMIN_EMAILS; a session the
// auth service no longer accepts (access removed) leaves the visitor signed out.
import { describe, expect, it, vi } from 'vitest'

const sessions = vi.hoisted(() => new Map<string, string>([['admin-token', 'admin@example.org'], ['member-token', 'member@example.org']]))
vi.mock('$lib/server/auth-config', () => ({ isAuthenticationEnabled: () => true }))
vi.mock('$lib/server/auth', () => ({
  AUTH_COOKIE_NAME: 'aic_session',
  authCookieOptions: () => ({}),
  getAuthService: () => ({
    getSession: (token: string) => (sessions.has(token) ? { email: sessions.get(token)!, expiresAt: 1 } : null),
    isAdmin: (email: string) => email === 'admin@example.org',
  }),
}))
vi.mock('$lib/server/tryitout/service', () => ({ startTryItOutService: () => {} }))

import { handle } from './hooks.server'

async function run(token: string | undefined, path = '/admin') {
  const event = {
    url: new URL(`http://localhost${path}`),
    request: new Request(`http://localhost${path}`),
    cookies: { get: () => token, set: vi.fn() },
    locals: {} as Record<string, unknown>,
    route: { id: path },
  }
  try {
    await handle({ event, resolve: async () => new Response('ok') } as unknown as Parameters<typeof handle>[0])
    return { locals: event.locals, redirect: null }
  } catch (e) {
    return { locals: event.locals, redirect: (e as { location: string }).location }
  }
}

describe('hooks.server admin role', () => {
  it('sets isAdmin from the auth service', async () => {
    expect((await run('admin-token')).locals.user).toEqual({ email: 'admin@example.org', isAdmin: true })
    expect((await run('member-token')).locals.user).toEqual({ email: 'member@example.org', isAdmin: false })
  })

  it('a session the service no longer accepts is signed out and sent to sign-in', async () => {
    const result = await run('removed-token')
    expect(result.locals.user).toBeNull()
    expect(result.redirect).toBe('/login?next=%2Fadmin')
  })
})
