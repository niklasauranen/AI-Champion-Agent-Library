// AUTH_DEV_LOGIN_CODES: under `npm run dev` the login code goes to the terminal instead of a mail service; a
// production build (dev=false) ignores the setting and mails as before.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const state = vi.hoisted(() => ({ dev: true, env: {} as Record<string, string | undefined>, mailed: [] as string[] }))
vi.mock('$app/environment', () => ({
  get dev() {
    return state.dev
  },
}))
vi.mock('$env/dynamic/private', () => ({ env: state.env }))
vi.mock('./mail', () => ({
  sendLoginCode: async (email: string) => {
    state.mailed.push(email)
  },
}))

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  state.mailed.length = 0
  vi.restoreAllMocks()
})

async function freshService(dev: boolean, devCodes: string | undefined) {
  vi.resetModules()
  const dir = mkdtempSync(join(tmpdir(), 'aic-devcodes-'))
  dirs.push(dir)
  state.dev = dev
  // In place: the mocked $env module holds this object.
  for (const k of Object.keys(state.env)) delete state.env[k]
  Object.assign(state.env, { AUTH_DB_PATH: join(dir, 'auth.db'), AUTH_ADMIN_EMAILS: 'admin@example.org', AUTH_DEV_LOGIN_CODES: devCodes })
  const auth = await import('./auth')
  return auth.getAuthService()
}

describe('parseDevLoginCodes', () => {
  it('is on only with the dev server and the setting true', async () => {
    const { parseDevLoginCodes } = await import('./auth-config')
    expect(parseDevLoginCodes('true', true)).toBe(true)
    expect(parseDevLoginCodes(' TRUE ', true)).toBe(true)
    expect(parseDevLoginCodes('true', false)).toBe(false)
    expect(parseDevLoginCodes(undefined, true)).toBe(false)
    expect(parseDevLoginCodes('1', true)).toBe(false)
  })
})

describe('the login code under npm run dev', () => {
  it('is printed in the terminal, not mailed, and signs in', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const service = await freshService(true, 'true')
    const challenge = await service.requestLoginCode('Admin@example.org')
    expect(state.mailed).toEqual([])
    const line = String(log.mock.calls.at(-1)?.[0])
    expect(line).toMatch(/^\[dev sign-in\] login code for admin@example\.org: \d{6} \(AUTH_DEV_LOGIN_CODES/)
    const code = line.match(/: (\d{6}) /)![1]
    const session = service.verifyLoginCode(challenge.challengeId, 'admin@example.org', code)
    expect(service.getSession(session.token)?.email).toBe('admin@example.org')
    service.close()
  })

  it('a production build mails it even with the setting on', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const service = await freshService(false, 'true')
    await service.requestLoginCode('admin@example.org')
    expect(state.mailed).toEqual(['admin@example.org'])
    expect(log).not.toHaveBeenCalled()
    service.close()
  })

  it('the dev server mails it when the setting is off', async () => {
    const service = await freshService(true, undefined)
    await service.requestLoginCode('admin@example.org')
    expect(state.mailed).toEqual(['admin@example.org'])
    service.close()
  })
})
