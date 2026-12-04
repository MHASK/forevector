import { useIntervalFn } from '@vueuse/core'
import { computed, shallowRef, watch, type ComputedRef } from 'vue'

import { setFrameEditors, type FrameEditor } from '@open-pencil/core/canvas'
import type { SceneGraph } from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'

import type { EditorStore } from '@/app/editor/session'
import { agentLogo } from '@/app/forevector/ai/agent-logo'
import { localAgentColor, presenceOf } from '@/app/presence/registry'
import type { AgentPresence } from '@/app/presence/types'
import { getTabsSnapshot } from '@/app/tabs'

import { placeOf, roomEdits } from './edits'

/*
 * Forevector: who is editing inside each frame now: a teammate whose edits to it came in the last
 * moments (`edits.ts`), and an agent at work on layers in it, as its presence says. The canvas
 * puts their names on the frame's title row and the Layers panel beside the frame's name; neither
 * moves anyone's view.
 */

/** How long after someone's last edit inside a frame they still count as editing it. */
export const EDITING_MS = 20_000
/** How often the labels catch up with time passing. */
const TICK_MS = 2_000

const now = shallowRef(Date.now())
const cached = new WeakMap<EditorStore, ComputedRef<ReadonlyMap<string, readonly FrameEditor[]>>>()

function add(
  byFrame: Map<string, FrameEditor[]>,
  seen: Set<string>,
  frameId: string,
  key: string,
  editor: FrameEditor
): void {
  if (seen.has(`${frameId}\n${key}`)) return
  seen.add(`${frameId}\n${key}`)
  const list = byFrame.get(frameId) ?? []
  list.push(editor)
  byFrame.set(frameId, list)
}

/** Who edits inside each frame of `store`'s document now, by the frame's ID, most recent first. */
export function frameEditorsOf(
  store: EditorStore
): ComputedRef<ReadonlyMap<string, readonly FrameEditor[]>> {
  let editors = cached.get(store)
  if (editors) return editors
  editors = computed(() => {
    const byFrame = new Map<string, FrameEditor[]>()
    const seen = new Set<string>()
    const at = now.value
    // This tab's own person is never labelled; its agents are, as anyone else's.
    for (const record of roomEdits(store).value) {
      if (at - record.at > EDITING_MS) break
      if (!record.frameId || (record.author.local && !record.author.agent)) continue
      const { name, color, agent, logo } = record.author
      add(byFrame, seen, record.frameId, record.author.key, { name, color, agent, logo })
    }
    const presence = presenceOf(store)
    const working: { agent: AgentPresence; color: Color }[] = [
      ...presence.peers.value.flatMap((peer) =>
        peer.agents.map((agent) => ({ agent, color: peer.color }))
      ),
      ...presence.agents.value.map((agent) => ({ agent, color: localAgentColor(store, agent.id) }))
    ]
    for (const { agent, color } of working) {
      if (agent.status !== 'editing') continue
      for (const id of agent.selection ?? []) {
        const frame = placeOf(store.graph, id)?.frame
        if (frame) {
          const logo = agentLogo(agent)
          add(byFrame, seen, frame.id, `agent:${agent.id}`, {
            name: agent.name,
            color,
            agent: true,
            ...(logo ? { logo } : {})
          })
        }
      }
    }
    return byFrame
  })
  cached.set(store, editors)
  return editors
}

function storeOf(graph: SceneGraph): EditorStore | null {
  for (const tab of getTabsSnapshot()) {
    if (tab.kind === 'document' && tab.store.graph === graph) return tab.store
  }
  return null
}

/** A map's contents as one string, to tell whether a tab's labels changed. */
function signature(editors: ReadonlyMap<string, readonly FrameEditor[]>): string {
  return [...editors]
    .map(([frame, list]) => `${frame}:${list.map((editor) => editor.name).join(',')}`)
    .join('\n')
}

function begin(): () => void {
  setFrameEditors((graph, node) => {
    const store = storeOf(graph)
    return store ? (frameEditorsOf(store).value.get(node.id) ?? []) : []
  })
  const ticker = useIntervalFn(() => {
    now.value = Date.now()
  }, TICK_MS)
  const drawn = new WeakMap<EditorStore, string>()
  const stop = watch(
    () =>
      getTabsSnapshot().flatMap((tab) =>
        tab.kind === 'document' ? [[tab.store, frameEditorsOf(tab.store).value] as const] : []
      ),
    (tabs) => {
      for (const [store, editors] of tabs) {
        const next = signature(editors)
        if (drawn.get(store) === next) continue
        drawn.set(store, next)
        store.requestRender()
      }
    }
  )
  return () => {
    stop()
    ticker.pause()
    setFrameEditors(null)
  }
}

let users = 0
let stopShared: (() => void) | null = null

/**
 * Puts who is editing on the frames of every open document while the editor is open. One layout
 * can mount before the one it replaces unmounts, so the labels stop only when the last one goes.
 */
export function startFrameEditors(): () => void {
  users += 1
  if (users === 1) stopShared = begin()
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    users -= 1
    if (users > 0) return
    stopShared?.()
    stopShared = null
  }
}
