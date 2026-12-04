/**
 * Forevector: Settings › MCP's servers on this computer: which ones the desktop app approved as
 * they stand, and the dialog that adds or edits one. Saving goes through an approval step that
 * shows the exact command line, unless the command line and variables are the ones approved.
 */
import { computed, ref, shallowRef, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { commandLine } from './command-line'
import { readMCPStdioApproval } from './native'
import {
  createMCPStdioDraft,
  matchesApproval,
  mcpStdioSettings,
  planMCPStdioServer,
  removeMCPStdioServer,
  saveMCPStdioServer,
  type MCPStdioDraftProblem,
  type MCPStdioPlan
} from './store'
import type { MCPStdioDraft, MCPStdioServer, MCPStdioServerID } from './types'

export type MCPStdioDialogStep = 'edit' | 'approve'

export function useMCPStdioSettings() {
  const servers = computed(() => mcpStdioSettings.value.servers)
  const approved = ref<Record<string, boolean>>({})
  const open = ref(false)
  const step = ref<MCPStdioDialogStep>('edit')
  const draft = ref<MCPStdioDraft>(createMCPStdioDraft())
  const problem = shallowRef<MCPStdioDraftProblem | null>(null)
  const plan = shallowRef<MCPStdioPlan | null>(null)
  const failure = ref<string | null>(null)
  const busy = ref(false)

  async function readApprovals(list: readonly MCPStdioServer[]) {
    const entries = await Promise.all(
      list.map(async (server) => {
        const approval = await readMCPStdioApproval(server.id).catch(() => null)
        return [server.id, matchesApproval(server, approval)] as const
      })
    )
    approved.value = Object.fromEntries(entries)
  }
  watch(servers, (list) => void readApprovals(list), { immediate: true })

  const editing = computed(() =>
    draft.value.id ? servers.value.find((server) => server.id === draft.value.id) : undefined
  )
  const approvalLine = computed(() =>
    plan.value ? commandLine(plan.value.server.command, plan.value.server.args) : ''
  )

  function start(server?: MCPStdioServer) {
    draft.value = createMCPStdioDraft(server)
    problem.value = null
    plan.value = null
    failure.value = null
    step.value = 'edit'
    open.value = true
  }

  function startEdit(id: MCPStdioServerID) {
    const server = servers.value.find((entry) => entry.id === id)
    if (server) start(server)
  }

  /** Whether `next` keeps the command line and variables the app approved already. */
  function keepsApproval(next: MCPStdioPlan): boolean {
    const before = editing.value
    return (
      next.env === 'keep' &&
      before !== undefined &&
      approved.value[before.id] &&
      before.command === next.server.command &&
      before.args.join('\0') === next.server.args.join('\0')
    )
  }

  async function save(approve: boolean) {
    if (!plan.value) return
    busy.value = true
    failure.value = null
    try {
      await saveMCPStdioServer(plan.value, approve)
      open.value = false
      await readApprovals(servers.value)
    } catch (error) {
      failure.value = errorMessage(error)
    } finally {
      busy.value = false
    }
  }

  /** Checks the fields, then asks for approval, or saves an edit that needs none. */
  async function next() {
    const result = planMCPStdioServer(draft.value)
    failure.value = null
    if (!result.ok) {
      const { ok: _ok, ...found } = result
      problem.value = found
      return
    }
    problem.value = null
    plan.value = result.plan
    if (keepsApproval(result.plan)) await save(false)
    else step.value = 'approve'
  }

  function back() {
    step.value = 'edit'
    failure.value = null
  }

  async function allow() {
    await save(true)
  }

  async function remove() {
    const id = draft.value.id
    if (!id) return
    busy.value = true
    try {
      await removeMCPStdioServer(id)
      open.value = false
    } catch (error) {
      failure.value = errorMessage(error)
    } finally {
      busy.value = false
    }
  }

  return {
    servers,
    approved,
    open,
    step,
    draft,
    problem,
    plan,
    failure,
    busy,
    editing,
    approvalLine,
    startAdd: () => start(),
    startEdit,
    next,
    back,
    allow,
    remove,
    commandLine
  }
}
