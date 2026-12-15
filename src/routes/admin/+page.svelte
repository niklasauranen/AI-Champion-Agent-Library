<script lang="ts">
  import type { ActionData, PageData } from './$types'

  let { data, form }: { data: PageData; form: ActionData } = $props()

  // Same text on the server and in the browser (no local time zone), so hydration matches.
  function when(ms: number | null): string {
    return ms === null ? '-' : `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`
  }

  let addResult = $derived(form?.action === 'add' && 'result' in form ? form.result : null)
  let removed = $derived(form?.action === 'remove' && !('error' in form) ? form : null)

  function confirmRemove(event: SubmitEvent, email: string) {
    if (!confirm(`Remove ${email}? Their sign-in ends at once.`)) event.preventDefault()
  }
</script>

<svelte:head>
  <title>Admin · AIC Agent Library</title>
</svelte:head>

<h1 class="text-2xl font-semibold text-gray-900">Admin</h1>
<p class="mt-2 text-sm text-gray-600">
  Who may sign in. Users added here are stored in the sign-in database and can sign in at once; removing a user also
  ends their open sessions.
</p>

{#if form && 'error' in form && form.error}
  <div id="admin-error" class="mt-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
    {form.error}
  </div>
{/if}

<section class="mt-8" aria-labelledby="add-heading">
  <h2 id="add-heading" class="text-lg font-semibold text-gray-900">Add users</h2>
  <form method="POST" action="?/add" class="mt-3 space-y-3">
    <label for="emails" class="block text-sm font-medium text-gray-800">
      Email addresses, separated by commas or new lines (at most {data.maxPerAdd} at a time)
    </label>
    <textarea
      id="emails"
      name="emails"
      rows="4"
      class="block w-full rounded-md border border-gray-500 px-3 py-2 shadow-sm focus-visible:border-brand-700 focus-visible:ring-2 focus-visible:ring-brand-700"
      value={form?.action === 'add' ? (form.emails ?? '') : ''}
    ></textarea>
    <button type="submit" class="rounded-md bg-brand-900 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Add</button>
  </form>

  {#if addResult}
    <div class="mt-4 rounded-md border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-800" role="status" data-testid="add-result">
      {#if addResult.added.length}<p>Added: {addResult.added.join(', ')}</p>{/if}
      {#if addResult.alreadyListed.length}<p>Already on the list: {addResult.alreadyListed.join(', ')}</p>{/if}
      {#if addResult.admins.length}<p>Already admins (no need to add): {addResult.admins.join(', ')}</p>{/if}
      {#if addResult.invalid.length}<p class="text-red-800">Not valid email addresses, left in the box: {addResult.invalid.join(', ')}</p>{/if}
    </div>
  {/if}
</section>

<section class="mt-10" aria-labelledby="users-heading">
  <h2 id="users-heading" class="text-lg font-semibold text-gray-900">Users ({data.users.length})</h2>

  {#if removed}
    <p class="mt-3 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800" role="status" data-testid="remove-result">
      Removed {removed.email}.
      {#if removed.stillAllowedByEnv}
        The server env file still lets this address sign in; remove it there too to end its access.
      {/if}
    </p>
  {/if}

  {#if data.users.length === 0}
    <p class="mt-3 text-sm text-gray-600">No users added yet.</p>
  {:else}
    <div class="mt-3 overflow-x-auto">
      <table class="min-w-full text-left text-sm">
        <thead class="border-b border-gray-200 text-gray-600">
          <tr>
            <th scope="col" class="py-2 pr-4 font-medium">Email</th>
            <th scope="col" class="py-2 pr-4 font-medium">Added by</th>
            <th scope="col" class="py-2 pr-4 font-medium">Added</th>
            <th scope="col" class="py-2 pr-4 font-medium">Last sign-in</th>
            <th scope="col" class="py-2 font-medium"><span class="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody>
          {#each data.users as user (user.email)}
            <tr class="border-b border-gray-100">
              <td class="py-2 pr-4 text-gray-900">{user.email}</td>
              <td class="py-2 pr-4 text-gray-600">{user.addedBy}</td>
              <td class="py-2 pr-4 text-gray-600">{when(user.addedAt)}</td>
              <td class="py-2 pr-4 text-gray-600">{when(user.lastSignInAt)}</td>
              <td class="py-2">
                <form method="POST" action="?/remove" onsubmit={(e) => confirmRemove(e, user.email)}>
                  <input type="hidden" name="email" value={user.email} />
                  <button type="submit" class="text-sm font-medium text-red-700 hover:underline" aria-label={`Remove ${user.email}`}>
                    Remove
                  </button>
                </form>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<section class="mt-10" aria-labelledby="env-heading">
  <h2 id="env-heading" class="text-lg font-semibold text-gray-900">Set in the server env file</h2>
  <p class="mt-2 text-sm text-gray-600">
    Read-only here; changed only on the server, and in effect after the next restart or deploy.
  </p>
  <dl class="mt-3 space-y-3 text-sm">
    <div>
      <dt class="font-medium text-gray-800">Admins (AUTH_ADMIN_EMAILS)</dt>
      <dd class="text-gray-600">{data.env.adminEmails.join(', ') || 'none'}</dd>
    </div>
    <div>
      <dt class="font-medium text-gray-800">Allowed addresses (AUTH_ALLOWED_EMAILS)</dt>
      <dd class="text-gray-600">{data.env.allowedEmails.join(', ') || 'none'}</dd>
    </div>
    <div>
      <dt class="font-medium text-gray-800">Allowed domains (AUTH_ALLOWED_EMAIL_DOMAINS)</dt>
      <dd class="text-gray-600">{data.env.allowedEmailDomains.join(', ') || 'none'}</dd>
    </div>
  </dl>
</section>

<section class="mt-10" aria-labelledby="audit-heading">
  <h2 id="audit-heading" class="text-lg font-semibold text-gray-900">Changes</h2>
  {#if data.audit.length === 0}
    <p class="mt-3 text-sm text-gray-600">No changes yet.</p>
  {:else}
    <ul class="mt-3 space-y-1 text-sm text-gray-700" data-testid="audit-log">
      {#each data.audit as entry, i (i)}
        <li>
          {when(entry.at)}: {entry.actor}
          {entry.action === 'remove' ? 'removed' : entry.action === 'import' ? 'imported' : 'added'}
          {entry.email}
        </li>
      {/each}
    </ul>
  {/if}
</section>
