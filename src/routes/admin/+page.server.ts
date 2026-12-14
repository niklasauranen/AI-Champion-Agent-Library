import { error, fail } from '@sveltejs/kit'
import type { Actions, PageServerLoad } from './$types'
import { MAX_USERS_PER_ADD, getAuthService, splitEmailList } from '$lib/server/auth'
import { isAuthenticationEnabled } from '$lib/server/auth-config'

/**
 * The admin panel: admins (AUTH_ADMIN_EMAILS in the server env file) add and remove the users who may sign in.
 * Everyone else gets 404, so the page does not show it exists; with AUTH_ENABLED=false there is no panel.
 * Admin status is checked again in every action. Changes are POST form actions, covered by SvelteKit's origin check.
 */
function requireAdmin(locals: App.Locals): string {
  if (!isAuthenticationEnabled() || !locals.user?.isAdmin) error(404, 'Not Found')
  return locals.user.email
}

export const load: PageServerLoad = async ({ locals }) => {
  requireAdmin(locals)
  const auth = getAuthService()
  return {
    users: auth.listUsers(),
    env: auth.envAccess(),
    audit: auth.auditLog(),
    maxPerAdd: MAX_USERS_PER_ADD,
  }
}

export const actions: Actions = {
  add: async ({ request, locals }) => {
    const actor = requireAdmin(locals)
    const text = String((await request.formData()).get('emails') ?? '')
    const emails = splitEmailList(text)
    if (emails.length === 0) return fail(400, { action: 'add' as const, emails: text, error: 'Enter at least one email address.' })
    if (emails.length > MAX_USERS_PER_ADD) {
      return fail(400, {
        action: 'add' as const,
        emails: text,
        error: `At most ${MAX_USERS_PER_ADD} addresses at a time; this has ${emails.length}.`,
      })
    }
    const result = getAuthService().addUsers(actor, emails)
    // Keep the invalid ones in the box so they can be corrected.
    return { action: 'add' as const, result, emails: result.invalid.join('\n') }
  },
  remove: async ({ request, locals }) => {
    const actor = requireAdmin(locals)
    const email = String((await request.formData()).get('email') ?? '')
      .trim()
      .toLowerCase()
    const auth = getAuthService()
    if (!auth.removeUser(actor, email)) {
      return fail(404, { action: 'remove' as const, email, error: `${email} is not on the user list.` })
    }
    return { action: 'remove' as const, email, stillAllowedByEnv: auth.allowedByEnvFile(email) }
  },
}
