/**
 * Forevector, Wave 1: Directions from the editor's chat. `/directions` and what to explore makes
 * a task of it on the file in front (its page, or the one layer selected) and starts three
 * directions of it, each along another axis (`versions/agents/directions.ts`): each runs on a
 * branch of its own and opens in its own review, where the person keeps one. The chat sends
 * nothing to the model for it.
 */
import { messageStores } from '@open-pencil/vue/i18n'

import { leadingCommand } from '@/app/ai/chat/references/command'
import type { ChatSubmission } from '@/app/ai/chat/submission/types'
import type { EditorStore } from '@/app/editor/session'
import { DIRECTIONS_MAX } from '@/app/forevector/versions/agents/directions'
import { taskFileKey, taskSpaceOf } from '@/app/forevector/work/tasks/view/target'
import { toast } from '@/app/shell/ui'

import type { TaskTarget } from '../types'
import { useWorkStore } from '../use'

/** The chat command, as `/` offers it. */
export const DIRECTIONS_COMMAND = 'directions'

/** A title as long as a task card shows whole. */
const TITLE_MAX = 80

/** What to explore when `message` starts with `/directions`, else null. */
export function directionsBrief(message: Pick<ChatSubmission, 'displayText'>): string | null {
  const command = leadingCommand(message.displayText)
  return command?.name === DIRECTIONS_COMMAND ? command.rest : null
}

/** A task's title from what to explore: its first line, cut at a word. */
export function briefTitle(brief: string): string {
  const line = brief.trim().split('\n')[0]?.trim() ?? ''
  if (line.length <= TITLE_MAX) return line
  const cut = line.slice(0, TITLE_MAX)
  const space = cut.lastIndexOf(' ')
  return `${(space > TITLE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** Where the directions point: the one layer selected, else the page in front. */
function targetIn(store: EditorStore): TaskTarget {
  const fileKey = taskFileKey(store)
  const pageId = store.state.currentPageId
  const [only, ...rest] = store.state.selectedIds
  const node = only && rest.length === 0 ? store.graph.getNode(only) : undefined
  if (node) return { fileKey, pageId, nodeId: node.id, label: node.name }
  return { fileKey, pageId, label: store.graph.getNode(pageId)?.name ?? store.state.documentName }
}

/**
 * Starts directions of `brief` on `store`'s file and says so; false, having said why, when it
 * can't: nothing to explore, or a file never saved, which no branch can start from.
 */
export async function startChatDirections(brief: string, store: EditorStore): Promise<boolean> {
  const t = messageStores['work/agent'].get()
  if (!brief.trim()) {
    toast.error(t.directionsNeedBrief)
    return false
  }
  if (taskFileKey(store).startsWith('recovery:')) {
    toast.error(t.directionsNeedFile)
    return false
  }
  const work = useWorkStore()
  const task = await work.createTask({
    space: taskSpaceOf(store, work.snapshot.value),
    title: briefTitle(brief),
    description: brief.trim(),
    target: targetIn(store)
  })
  const { startAgentDirections } = await import('./review')
  await startAgentDirections(task.id, DIRECTIONS_MAX, 'mixed')
  toast.info(t.directionsStarted)
  return true
}
