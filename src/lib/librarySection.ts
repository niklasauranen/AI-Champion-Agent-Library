// The library's two main sections, shown as tabs under the top bar (LibraryTabs.svelte): the agent catalog and the
// pipelines. Which tab a page belongs to follows from its path; pages outside both (sign-in, MCP test, errors) get none.

export type LibrarySection = 'catalog' | 'pipelines'

export const LIBRARY_TABS: readonly { id: LibrarySection; label: string; href: string }[] = [
  { id: 'catalog', label: 'Agent catalog', href: '/catalog' },
  { id: 'pipelines', label: 'Pipelines', href: '/pipelines' },
]

const under = (path: string, root: string) => path === root || path.startsWith(`${root}/`)

/** The section a path belongs to: the catalog with its agent and compare pages, or the pipelines with their pages. */
export function librarySection(pathname: string): LibrarySection | null {
  if (under(pathname, '/catalog') || under(pathname, '/agents') || under(pathname, '/compare')) return 'catalog'
  if (under(pathname, '/pipelines')) return 'pipelines'
  return null
}
