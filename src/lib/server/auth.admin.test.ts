// The admin role (AUTH_ADMIN_EMAILS), the user list in the sign-in database, and the one-time import of the env
// file's allow-list (deploy/import-env-users.cjs).
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import Database from 'better-sqlite3'
import { AuthService, MAX_USERS_PER_ADD, splitEmailList } from './auth'

const tempDirs: string[] = []
afterEach(() => {
  for (const directory of tempDirs.splice(0)) rmSync(directory, { recursive: true, force: true })
})

function tempDb(): string {
  const directory = mkdtempSync(join(tmpdir(), 'aic-admin-'))
  tempDirs.push(directory)
  return join(directory, 'auth.db')
}

type Options = { allowedEmails?: string[]; allowedEmailDomains?: string[]; adminEmails?: string[]; now?: () => number }

function service(options: Options = {}, dbPath = tempDb()) {
  const sent: Array<{ email: string; code: string }> = []
  const auth = new AuthService({
    dbPath,
    allowedEmails: options.allowedEmails ?? [],
    allowedEmailDomains: options.allowedEmailDomains,
    adminEmails: options.adminEmails ?? ['admin@example.org'],
    sendCode: async (email, code) => {
      sent.push({ email, code })
    },
    now: options.now,
  })
  return { auth, sent, dbPath }
}

async function signIn(auth: AuthService, sent: Array<{ email: string; code: string }>, email: string) {
  const challenge = await auth.requestLoginCode(email)
  return auth.verifyLoginCode(challenge.challengeId, email, sent.at(-1)!.code)
}

describe('admins (AUTH_ADMIN_EMAILS)', () => {
  it('may sign in with no other allow-list, and are admins; nobody else is', async () => {
    const { auth, sent } = service({ adminEmails: [' Admin@Example.org '] })
    const session = await signIn(auth, sent, 'admin@example.org')
    expect(auth.getSession(session.token)?.email).toBe('admin@example.org')
    expect(auth.isAdmin('ADMIN@example.org')).toBe(true)
    expect(auth.isAdmin('member@example.org')).toBe(false)
    await expect(auth.requestLoginCode('member@example.org')).rejects.toMatchObject({ code: 'not_allowed' })
    auth.close()
  })

  it('with no admins, no env lists and no users, sign-in reports the missing configuration', async () => {
    const { auth } = service({ adminEmails: [] })
    await expect(auth.requestLoginCode('member@example.org')).rejects.toMatchObject({ code: 'configuration' })
    auth.close()
  })

  it('a user list alone is a configuration (the env lists may be removed after the import)', async () => {
    const { auth, sent } = service({ adminEmails: [] })
    auth.addUsers('admin@example.org', ['member@example.org'])
    await signIn(auth, sent, 'member@example.org')
    expect(sent).toHaveLength(1)
    auth.close()
  })
})

describe('the user list', () => {
  it('splits an "Add users" box on commas, semicolons, spaces and new lines, lowercased', () => {
    expect(splitEmailList(' A@x.org, b@x.org;c@x.org\n\nD@X.ORG  e@x.org ')).toEqual([
      'a@x.org',
      'b@x.org',
      'c@x.org',
      'd@x.org',
      'e@x.org',
    ])
    expect(MAX_USERS_PER_ADD).toBe(200)
  })

  it('adds users, reporting those already listed, admins and invalid addresses; they can sign in at once', async () => {
    let now = 1_000_000
    const { auth, sent } = service({ now: () => now })
    expect(auth.addUsers('Admin@example.org', ['one@example.org'])).toEqual({
      added: ['one@example.org'],
      alreadyListed: [],
      admins: [],
      invalid: [],
    })
    now += 1000
    expect(
      auth.addUsers('admin@example.org', ['two@example.org', 'One@Example.org', 'admin@example.org', 'not-an-email', 'two@example.org']),
    ).toEqual({ added: ['two@example.org'], alreadyListed: ['one@example.org'], admins: ['admin@example.org'], invalid: ['not-an-email'] })

    expect(auth.listUsers()).toEqual([
      { email: 'one@example.org', addedBy: 'admin@example.org', addedAt: 1_000_000, lastSignInAt: null },
      { email: 'two@example.org', addedBy: 'admin@example.org', addedAt: 1_001_000, lastSignInAt: null },
    ])

    now += 1000
    await signIn(auth, sent, 'two@example.org')
    expect(auth.listUsers()[1].lastSignInAt).toBe(1_002_000)
    expect(auth.isAdmin('two@example.org')).toBe(false)
    auth.close()
  })

  it('removing a user ends their open sessions and pending codes, and is logged', async () => {
    let now = 1_000_000
    const { auth, sent } = service({ now: () => now })
    auth.addUsers('admin@example.org', ['member@example.org'])
    const session = await signIn(auth, sent, 'member@example.org')
    const pending = await auth.requestLoginCode('member@example.org')
    now += 1000

    expect(auth.removeUser('admin@example.org', 'Member@Example.org')).toBe(true)
    expect(auth.getSession(session.token)).toBeNull()
    expect(() => auth.verifyLoginCode(pending.challengeId, 'member@example.org', sent.at(-1)!.code)).toThrow()
    await expect(auth.requestLoginCode('member@example.org')).rejects.toMatchObject({ code: 'not_allowed' })
    expect(auth.listUsers()).toEqual([])
    expect(auth.removeUser('admin@example.org', 'member@example.org')).toBe(false)

    expect(auth.auditLog()).toEqual([
      { at: 1_001_000, actor: 'admin@example.org', action: 'remove', email: 'member@example.org' },
      { at: 1_000_000, actor: 'admin@example.org', action: 'add', email: 'member@example.org' },
    ])
    auth.close()
  })

  it('a code requested before the removal no longer signs in', async () => {
    const { auth, sent, dbPath } = service()
    auth.addUsers('admin@example.org', ['member@example.org'])
    const challenge = await auth.requestLoginCode('member@example.org')
    const code = sent.at(-1)!.code
    // Removed by another route than removeUser (straight in the database): the verify step checks again.
    const other = new Database(dbPath)
    other.prepare('DELETE FROM allowed_users').run()
    other.close()
    expect(() => auth.verifyLoginCode(challenge.challengeId, 'member@example.org', code)).toThrow(/not authorized/)
    auth.close()
  })

  it('removing a user the env file also allows keeps their session, and says so', async () => {
    const { auth, sent } = service({ allowedEmails: ['member@example.org'] })
    auth.addUsers('admin@example.org', ['member@example.org'])
    const session = await signIn(auth, sent, 'member@example.org')
    expect(auth.removeUser('admin@example.org', 'member@example.org')).toBe(true)
    expect(auth.allowedByEnvFile('member@example.org')).toBe(true)
    expect(auth.getSession(session.token)?.email).toBe('member@example.org')
    auth.close()
  })

  it('a session ends on the next request once the env file no longer allows the email', async () => {
    const first = service({ allowedEmails: ['member@example.org'] })
    const session = await signIn(first.auth, first.sent, 'member@example.org')
    first.auth.close()
    // The next deploy, with the address taken out of the env file.
    const after = service({ allowedEmails: [] }, first.dbPath)
    expect(after.auth.getSession(session.token)).toBeNull()
    after.auth.close()
  })

  it('the env lists are shown sorted and normalised', () => {
    const { auth } = service({ allowedEmails: ['B@x.org', 'a@x.org'], allowedEmailDomains: ['@Partner.org'], adminEmails: ['Admin@x.org'] })
    expect(auth.envAccess()).toEqual({ adminEmails: ['admin@x.org'], allowedEmails: ['a@x.org', 'b@x.org'], allowedEmailDomains: ['partner.org'] })
    auth.close()
  })
})

describe('deploy/import-env-users.cjs (one-time import of AUTH_ALLOWED_EMAILS)', () => {
  const script = 'deploy/import-env-users.cjs'
  // As deploy/import-env-users.sh runs it: node -e "<script>" -- [--dry-run], with only the container's env.
  function runImport(env: Record<string, string>, args: string[] = []) {
    const result = spawnSync(process.execPath, ['-e', readFileSync(script, 'utf8'), '--', ...args], {
      env: { PATH: process.env.PATH ?? '', ...env },
      encoding: 'utf8',
    })
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    return result.stdout
  }
  const tableSql = (dbPath: string) =>
    (
      new Database(dbPath, { readonly: true })
        .prepare("SELECT name, sql FROM sqlite_master WHERE name IN ('allowed_users', 'access_audit') ORDER BY name")
        .all() as Array<{ name: string; sql: string }>
    ).map((r) => ({ name: r.name, sql: r.sql.replace(/\s+/g, ' ') }))

  it('imports the listed addresses, skipping admins and invalid ones, prints counts only, and is idempotent', () => {
    const dbPath = tempDb()
    const env = {
      AUTH_DB_PATH: dbPath,
      AUTH_ADMIN_EMAILS: 'admin@example.org',
      AUTH_ALLOWED_EMAILS: 'One@example.org, two@example.org,admin@example.org,not-an-email,one@example.org',
      AUTH_ALLOWED_EMAIL_DOMAINS: 'partner.org',
    }
    const out = runImport(env)
    expect(out).toContain('Imported 2 of 4 addresses from AUTH_ALLOWED_EMAILS')
    expect(out).toContain('0 already on the user list, 1 admins (not imported), 1 not valid email addresses (not imported). The user list has 2 users.')
    expect(out).toContain('AUTH_ALLOWED_EMAIL_DOMAINS (1 domains) is not imported')
    expect(out).not.toMatch(/one@|two@|admin@/)

    const { auth, sent } = service({ adminEmails: ['admin@example.org'] }, dbPath)
    expect(auth.listUsers().map((u) => [u.email, u.addedBy])).toEqual([
      ['one@example.org', 'import from the server env file'],
      ['two@example.org', 'import from the server env file'],
    ])
    expect(auth.auditLog().map((e) => e.action)).toEqual(['import', 'import'])
    // The imported users can sign in with the env list gone.
    return signIn(auth, sent, 'two@example.org').then(() => {
      auth.close()
      const again = runImport(env)
      expect(again).toContain('Imported 0 of 4 addresses from AUTH_ALLOWED_EMAILS')
      expect(again).toContain('2 already on the user list')
    })
  })

  it('--dry-run reports and changes nothing; with every address valid it says the env list can go', () => {
    const dbPath = tempDb()
    const env = { AUTH_DB_PATH: dbPath, AUTH_ALLOWED_EMAILS: 'a@example.org,b@example.org' }
    const dry = runImport(env, ['--dry-run'])
    expect(dry).toContain('Dry run, nothing changed. Would import 2 of 2 addresses')
    expect(dry).not.toContain('can be removed')
    expect((new Database(dbPath).prepare('SELECT COUNT(*) AS n FROM allowed_users').get() as { n: number }).n).toBe(0)
    expect(runImport(env)).toContain('AUTH_ALLOWED_EMAILS can be removed from the env file (keep AUTH_ADMIN_EMAILS)')
  })

  it('creates the same tables as the app, before or after the app first opened the database', () => {
    const byApp = tempDb()
    service({}, byApp).auth.close()
    runImport({ AUTH_DB_PATH: byApp, AUTH_ALLOWED_EMAILS: 'a@example.org' })
    const byScript = tempDb()
    runImport({ AUTH_DB_PATH: byScript, AUTH_ALLOWED_EMAILS: 'a@example.org' })
    expect(tableSql(byScript)).toEqual(tableSql(byApp))
    expect(tableSql(byApp)).toHaveLength(2)
    // The app opens a database the script created first.
    const { auth } = service({}, byScript)
    expect(auth.listUsers().map((u) => u.email)).toEqual(['a@example.org'])
    auth.close()
  })

  it('the wrapper runs it in the app container with the arguments passed on', () => {
    const sh = readFileSync('deploy/import-env-users.sh', 'utf8')
    expect(sh).toContain('name="${APP_CONTAINER_NAME:-aic-agent-library}"')
    expect(sh).toContain('podman exec "$name" node -e "$(cat deploy/import-env-users.cjs)" -- "$@"')
  })
})

describe('deploy/validate-env.cjs', () => {
  function validate(env: Record<string, string>) {
    return spawnSync(process.execPath, ['deploy/validate-env.cjs'], {
      env: { PATH: process.env.PATH ?? '', ORIGIN: 'https://library.example.org', AUTH_EMAIL_FROM: 'x@example.org', BREVO_API_KEY: 'k', ...env },
      encoding: 'utf8',
    })
  }

  it('accepts AUTH_ADMIN_EMAILS alone as a way in', () => {
    expect(validate({ AUTH_ADMIN_EMAILS: 'admin@example.org' }).status).toBe(0)
    expect(validate({ AUTH_ALLOWED_EMAILS: 'a@example.org' }).status).toBe(0)
  })

  it('still fails with no admins and no allow-lists', () => {
    const result = validate({})
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('AUTH_ADMIN_EMAILS, AUTH_ALLOWED_EMAILS or AUTH_ALLOWED_EMAIL_DOMAINS is required')
  })
})
