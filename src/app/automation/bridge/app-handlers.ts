import { isRecord } from '@open-pencil/std/records'

import { agentHandleOf, moveAgentTo, readAgentSession, withSubagent } from '@/app/automation/agents'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { isAutomationUndoLabel } from '@/app/automation/execution/editor'
import { outsideAgentName } from '@/app/forevector/automation/agent-names'
import { isAgentUndoLabel, isOwnUndoLabel } from '@/app/forevector/teammates/undo'
import { recentFiles } from '@/app/recent-files'
import { readAutomationSettings, updateAutomationSettings } from '@/app/settings/automation'
import { activeTab, switchTab, type TabOpenOptions } from '@/app/tabs'

/**
 * Forevector: where an agent's new or opened document takes its tab. Behind the document the
 * person is working in, which stays in front; with none in front, as on Home or a New file tab,
 * it comes forward, so the person sees what they asked for. A call with no agent behind it, the
 * person's own from the CLI, brings it forward.
 */
export function agentTabOpening(args: unknown): TabOpenOptions {
  const agent = isRecord(args) ? readAgentSession(args.agent) : null
  return { activate: !agent || activeTab.value?.kind !== 'document' }
}

export async function handleActivateDocument(
  target: AutomationTarget,
  args: unknown
): Promise<unknown> {
  // Forevector: an agent's call never moves the person's tab or page. Its session works on the
  // document from now on (`rememberSessionDocument`), and on the page when it names one, where
  // it shows; the person follows it there if they choose. Only a call with no agent behind it,
  // the person's own from the CLI, brings the tab to the front.
  const agent = isRecord(args) ? readAgentSession(args.agent) : null
  if (agent) {
    if (isRecord(args) && typeof args.page_id === 'string' && args.page_id.length > 0) {
      moveAgentTo(target.store, withSubagent(agent), target.pageId)
    }
    return { ok: true, result: { activated: true } }
  }
  switchTab(target.documentId)
  if (target.store.state.currentPageId !== target.pageId) {
    await target.store.switchPage(target.pageId)
  }
  return { ok: true, result: { activated: true } }
}

type HistoryDirection = 'undo' | 'redo'

// The history is shared with the person in the editor, so automation steps back only
// through its own changes, and only while they are on top. A path being edited or drawn records
// its last change when undo runs, which would put the person's change on top, so it waits.
function stepHistory(target: AutomationTarget, direction: HistoryDirection, args?: unknown) {
  const store = target.store
  if (store.state.nodeEditState) {
    throw new Error('The document is in vector edit mode; finish editing in the app first')
  }
  if (store.state.penState) {
    throw new Error('A path is being drawn with the pen; finish it in the app first')
  }
  const available = direction === 'undo' ? store.undo.canUndo : store.undo.canRedo
  if (!available) return { applied: false, label: null }
  const label = direction === 'undo' ? store.undo.undoLabel : store.undo.redoLabel
  if (!isAutomationUndoLabel(label)) {
    const change = direction === 'undo' ? 'last change' : 'last undone change'
    throw new Error(
      `The ${change}${label ? ` ("${label}")` : ''} was made in the editor, not through automation; ${direction} it there`
    )
  }
  // Forevector: an agent steps back only through its own steps, never another agent's.
  const session = isRecord(args) ? readAgentSession(args.agent) : null
  // One that has not worked here since it came back goes by its program's name.
  const own = session
    ? (agentHandleOf(store, withSubagent(session))?.name ??
      outsideAgentName(session.client, new Set()) ??
      undefined)
    : undefined
  if (session && isAgentUndoLabel(label) && !(own && isOwnUndoLabel(label, own))) {
    throw new Error(
      `The ${direction === 'undo' ? 'last change' : 'last undone change'} ("${label}") is another agent's; only it or a person can ${direction} it`
    )
  }
  if (direction === 'undo') store.undoAction()
  else store.redoAction()
  return { applied: true, label }
}

export async function handleUndo(target: AutomationTarget, args: unknown): Promise<unknown> {
  return { ok: true, result: stepHistory(target, 'undo', args) }
}

export async function handleRedo(target: AutomationTarget, args: unknown): Promise<unknown> {
  return { ok: true, result: stepHistory(target, 'redo', args) }
}

export function handleGetSettings(): unknown {
  return { ok: true, result: { settings: readAutomationSettings() } }
}

/** Local design files from the recent files list, newest first, within the user's limit. */
export function handleListRecentFiles(): unknown {
  const files = recentFiles.value.flatMap((document) =>
    document.kind === 'local'
      ? [{ path: document.path, name: document.name, updated_at: document.updatedAt }]
      : []
  )
  return { ok: true, result: { files } }
}

export function handleUpdateSettings(args: unknown): unknown {
  const settings = (args as { settings?: unknown } | undefined)?.settings
  return { ok: true, result: { settings: updateAutomationSettings(settings ?? {}) } }
}
