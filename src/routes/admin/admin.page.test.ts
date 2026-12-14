// @vitest-environment jsdom
// The admin panel page and the header's "Admin" link (admins only).
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import Page from './+page.svelte'
import Layout from '../+layout.svelte'
import { expectNoAxeViolations } from '$lib/testing/axe'

const data = {
  users: [
    { email: 'one@example.org', addedBy: 'admin@example.org', addedAt: Date.UTC(2026, 11, 1, 9, 30), lastSignInAt: null },
    { email: 'two@example.org', addedBy: 'import from the server env file', addedAt: 0, lastSignInAt: Date.UTC(2026, 11, 2, 10, 0) },
  ],
  env: { adminEmails: ['admin@example.org'], allowedEmails: [], allowedEmailDomains: ['partner.org'] },
  audit: [{ at: Date.UTC(2026, 11, 1, 9, 30), actor: 'admin@example.org', action: 'add', email: 'one@example.org' }],
  maxPerAdd: 200,
}

describe('admin page', () => {
  it('lists the users with a remove button each, the env lists and the changes; passes axe', async () => {
    const { container, getByRole, getByTestId } = render(Page, { props: { data, form: null } as never })
    const rows = container.querySelectorAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('2026-12-01 09:30 UTC')
    expect(rows[0].textContent).toContain('-')
    expect(rows[1].textContent).toContain('2026-12-02 10:00 UTC')
    expect(getByRole('button', { name: 'Remove two@example.org' })).toBeTruthy()
    expect(container.textContent).toContain('Allowed domains (AUTH_ALLOWED_EMAIL_DOMAINS)')
    expect(container.textContent).toContain('partner.org')
    expect(getByTestId('audit-log').textContent).toMatch(/admin@example\.org\s+added\s+one@example\.org/)
    await expectNoAxeViolations(container)
  })

  it('reports what an add did, and a removal the env file still allows', () => {
    const added = render(Page, {
      props: {
        data,
        form: { action: 'add', emails: 'bad', result: { added: ['a@x.org'], alreadyListed: ['b@x.org'], admins: [], invalid: ['bad'] } },
      } as never,
    })
    const text = added.getByTestId('add-result').textContent ?? ''
    expect(text).toContain('Added: a@x.org')
    expect(text).toContain('Already on the list: b@x.org')
    expect(text).toContain('left in the box: bad')
    expect((added.container.querySelector('#emails') as HTMLTextAreaElement).value).toBe('bad')
    added.unmount()

    const removed = render(Page, { props: { data, form: { action: 'remove', email: 'c@x.org', stillAllowedByEnv: true } } as never })
    expect(removed.getByTestId('remove-result').textContent).toContain('The server env file still lets this address sign in')
  })
})

describe('header Admin link', () => {
  const empty = createRawSnippet(() => ({ render: () => '<p>page</p>' }))
  const link = (user: unknown) =>
    render(Layout, { props: { data: { user }, children: empty } as never }).container.querySelector('[data-testid="admin-link"]')

  it('is shown to admins only', () => {
    expect(link({ email: 'admin@example.org', isAdmin: true })?.getAttribute('href')).toBe('/admin')
    expect(link({ email: 'member@example.org', isAdmin: false })).toBeNull()
    expect(link(null)).toBeNull()
  })
})
