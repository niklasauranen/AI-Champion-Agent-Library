// The admin panel's server side: 404 for everyone but admins (and with sign-in off), and the add/remove actions,
// each checking admin status again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { AuthService } from '$lib/server/auth'

const state = vi.hoisted(() => ({ authEnabled: true, auth: null as unknown }))
vi.mock('$lib/server/auth-config', () => ({ isAuthenticationEnabled: () => state.authEnabled }))
vi.mock('$lib/server/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('$lib/server/auth')>()),
  getAuthService: () => state.auth,
}))

import { actions, load } from './+page.server'

let dir = ''
let auth: AuthService
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aic-admin-route-'))
  auth = new AuthService({
    dbPath: join(dir, 'auth.db'),
    allowedEmails: ['env.user@example.org'],
    allowedEmailDomains: ['partner.org'],
    adminEmails: ['admin@example.org'],
    sendCode: async () => {},
  })
  state.auth = auth
  state.authEnabled = true
})
afterEach(() => {
  auth.close()
  rmSync(dir, { recursive: true, force: true })
})

const admin = { user: { email: 'admin@example.org', isAdmin: true } }
const member = { user: { email: 'member@example.org', isAdmin: false } }

function post(fields: Record<string, string>) {
  const body = new FormData()
  for (const [k, v] of Object.entries(fields)) body.set(k, v)
  return new Request('http://localhost/admin', { method: 'POST', body })
}

async function status(fn: () => unknown): Promise<number | null> {
  try {
    await fn()
    return null
  } catch (e) {
    return (e as { status: number }).status
  }
}

type LoadData = Exclude<Awaited<ReturnType<typeof load>>, void>
const runLoad = (locals: unknown) => load({ locals } as never) as Promise<LoadData>
const runAction = (name: 'add' | 'remove', locals: unknown, fields: Record<string, string>) =>
  (actions[name] as (e: unknown) => Promise<Record<string, unknown>>)({ locals, request: post(fields) })

describe('/admin access', () => {
  it('is 404 for signed-in non-admins, anonymous visitors, and everyone when sign-in is off', async () => {
    expect(await status(() => runLoad(member))).toBe(404)
    expect(await status(() => runLoad({ user: null }))).toBe(404)
    state.authEnabled = false
    expect(await status(() => runLoad(admin))).toBe(404)
  })

  it('every action checks admin status again', async () => {
    expect(await status(() => runAction('add', member, { emails: 'x@example.org' }))).toBe(404)
    auth.addUsers('admin@example.org', ['x@example.org'])
    expect(await status(() => runAction('remove', member, { email: 'x@example.org' }))).toBe(404)
    expect(auth.listUsers().map((u) => u.email)).toEqual(['x@example.org'])
  })

  it('shows admins the user list, the env lists and the changes', async () => {
    auth.addUsers('admin@example.org', ['x@example.org'])
    const data = await runLoad(admin)
    expect(data.users.map((u: { email: string }) => u.email)).toEqual(['x@example.org'])
    expect(data.env).toEqual({
      adminEmails: ['admin@example.org'],
      allowedEmails: ['env.user@example.org'],
      allowedEmailDomains: ['partner.org'],
    })
    expect(data.audit).toHaveLength(1)
    expect(data.maxPerAdd).toBe(200)
  })
})

describe('/admin actions', () => {
  it('add: adds the valid addresses, keeps the invalid ones in the box', async () => {
    const result = await runAction('add', admin, { emails: 'New@example.org, bad-address\nadmin@example.org' })
    expect(result).toEqual({
      action: 'add',
      result: { added: ['new@example.org'], alreadyListed: [], admins: ['admin@example.org'], invalid: ['bad-address'] },
      emails: 'bad-address',
    })
    expect(auth.listUsers()[0]).toMatchObject({ email: 'new@example.org', addedBy: 'admin@example.org' })
  })

  it('add: an empty box or too many addresses is refused', async () => {
    expect(await runAction('add', admin, { emails: ' \n ' })).toMatchObject({ status: 400, data: { error: 'Enter at least one email address.' } })
    const many = Array.from({ length: 201 }, (_, i) => `u${i}@example.org`).join(',')
    expect(await runAction('add', admin, { emails: many })).toMatchObject({
      status: 400,
      data: { error: 'At most 200 addresses at a time; this has 201.' },
    })
    expect(auth.listUsers()).toEqual([])
  })

  it('remove: removes, and says when the env file still lets the address in', async () => {
    auth.addUsers('admin@example.org', ['x@example.org', 'env.user@example.org'])
    expect(await runAction('remove', admin, { email: 'X@example.org' })).toEqual({
      action: 'remove',
      email: 'x@example.org',
      stillAllowedByEnv: false,
    })
    expect(await runAction('remove', admin, { email: 'env.user@example.org' })).toMatchObject({ stillAllowedByEnv: true })
    expect(await runAction('remove', admin, { email: 'x@example.org' })).toMatchObject({
      status: 404,
      data: { error: 'x@example.org is not on the user list.' },
    })
    expect(auth.auditLog().map((e) => `${e.action} ${e.email}`)).toEqual([
      'remove env.user@example.org',
      'remove x@example.org',
      'add env.user@example.org',
      'add x@example.org',
    ])
  })
})
