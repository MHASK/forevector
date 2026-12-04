/**
 * Forevector: the tools an agent reads which line a document's tab is on with, so it can tell the
 * person where its work went. Editing a file starts a branch of it (user, 2026-12-04: branch on
 * every file, the file on disk too): saves go to the branch, and the file changes only when a
 * person merges it. Both only read; there is no merge tool, as agents never merge. Nothing here
 * reaches Node, as the app reads the list in the browser; the server sends them to the app as it
 * sends undo (`registration.ts`), and the app answers in
 * `src/app/forevector/versions/agents/branch-target.ts`.
 */
import type { ToolDescriptor } from '#mcp/tool/metadata'

export const BRANCH_TOOLS = [
  {
    name: 'get_branch',
    description:
      "The line a document's tab is on: main, or a branch with its task, stage, and what its merge waits for. " +
      'On a branch, saves go to the branch and the file changes only when a person merges it: tell the person so. Agents cannot merge.'
  },
  {
    name: 'list_branches',
    description:
      "A document file's open branches, each with its task, stage, author, and review rounds, and which one the tab shows. Read only; a person merges a branch."
  }
] as const

/** The branch tools' descriptors, beside the app's own document tools. */
export function branchToolDescriptors(): ToolDescriptor[] {
  return BRANCH_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    effect: 'read',
    availability: 'default',
    capabilities: ['document:read'],
    enabled: true
  }))
}
