/**
 * Forevector: Suggest runs on this device. Each run's hidden copy is followed as its agent edits
 * it, so the document's suggestions stay live while it works; once the run ends they stay until a
 * person decided on each or dismisses the rest, or the document closes.
 */
import { shallowRef } from 'vue'

import type { EditorStore } from '@/app/editor/session'
import type { DocSnapshot } from '@/app/forevector/versions/engine/types'
import type { TaskId } from '@/app/forevector/work/types'

import { onAgentEdit } from '../live/session'
import { beginSuggest, refreshSuggestions, type SuggestSession } from './session'

/** How long the suggestions wait after an agent's edit before they are read again. */
const REFRESH_DELAY_MS = 250

interface Followed {
  readonly session: SuggestSession<EditorStore>
  stop: () => void
}

const followed = new Map<TaskId, Followed>()
/** The Suggest runs whose suggestions show, for the bar and list; bumped as they change. */
export const suggestSessions = shallowRef<ReadonlyMap<TaskId, SuggestSession<EditorStore>>>(
  new Map()
)

function publish(): void {
  suggestSessions.value = new Map([...followed].map(([id, entry]) => [id, entry.session]))
}

/** Starts a Suggest run's hidden copy and follows its agent's edits there. */
export function startSuggesting(options: {
  taskId: TaskId
  runId: string
  agent: string
  target: EditorStore
  base: DocSnapshot
  copy: EditorStore
}): SuggestSession<EditorStore> {
  dismissSuggestions(options.taskId)
  const session = beginSuggest(options)
  let timer: ReturnType<typeof setTimeout> | null = null
  const stopEdits = onAgentEdit(options.copy, () => {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      refreshSuggestions(session)
    }, REFRESH_DELAY_MS)
  })
  followed.set(options.taskId, {
    session,
    stop: () => {
      stopEdits()
      if (timer) clearTimeout(timer)
    }
  })
  refreshSuggestions(session)
  publish()
  return session
}

/** The run stopped editing its copy: what it suggested stays for the person to decide on. */
export function stopSuggesting(session: SuggestSession<EditorStore>): void {
  session.active = false
  refreshSuggestions(session)
  publish()
}

/** Drops a run's suggestions not decided on, with its hidden copy. */
export function dismissSuggestions(taskId: TaskId): void {
  const entry = followed.get(taskId)
  if (!entry) return
  entry.stop()
  entry.session.active = false
  entry.session.copy.dispose()
  followed.delete(taskId)
  publish()
}

/** The Suggest runs whose suggestions show in `store`'s document. */
export function suggestionsIn(store: EditorStore | null): SuggestSession<EditorStore>[] {
  if (!store) return []
  return [...suggestSessions.value.values()].filter((session) => session.target === store)
}

/** A task's Suggest run on this device, going or ended, while its suggestions show. */
export function suggestSessionOf(taskId: TaskId): SuggestSession<EditorStore> | undefined {
  return suggestSessions.value.get(taskId)
}
