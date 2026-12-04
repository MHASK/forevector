/**
 * Forevector: where an agent's question shows. Under its call, while a transcript on screen shows
 * that call (`showInline`). Otherwise with the other questions: in the editor's chat while a file
 * is in front, with a quiet count on the rail's Agents item while that chat is not open; in the
 * canvas's own agent chat while an artboard canvas is in front, with the same count on its rail
 * (on its start screen before a project is open, which has neither); else in Home's agent pane. Nothing opens a panel or moves the person's view to show one.
 */
import { computed, shallowRef, type InjectionKey, type Ref } from 'vue'

import type { TabKind } from '@/app/tabs/state'

import type { AgentAsk } from './asks'

/** Where the questions not shown under their call go. */
export type AskPlace = 'editor' | 'canvas' | 'home'

/**
 * The editor's chat while a file is in front, the canvas's chat while an artboard canvas is, and
 * Home's agent pane otherwise: never a pane hidden behind the tab the person looks at.
 */
export function askPlace(front: TabKind | undefined): AskPlace {
  if (front === 'document') return 'editor'
  if (front === 'canvas') return 'canvas'
  return 'home'
}

/** The questions a place shows with the others: those its place takes, not shown under a call. */
export function asksAt(
  place: AskPlace,
  options: {
    asks: readonly AgentAsk[]
    front: TabKind | undefined
    inline: ReadonlySet<string>
  }
): AgentAsk[] {
  if (askPlace(options.front) !== place) return []
  return options.asks.filter(
    (ask) => ask.toolCallId === null || !options.inline.has(ask.toolCallId)
  )
}

/** How many cards under each call are on screen now, by the call's id. */
const inlineCount = shallowRef<ReadonlyMap<string, number>>(new Map())

/** The calls whose question shows under them on screen now. */
export const inlineCalls = computed<ReadonlySet<string>>(() => new Set(inlineCount.value.keys()))

/** A card under `toolCallId` shows on screen; returns what says it went. */
export function showInline(toolCallId: string): () => void {
  const next = new Map(inlineCount.value)
  next.set(toolCallId, (next.get(toolCallId) ?? 0) + 1)
  inlineCount.value = next
  let shown = true
  return () => {
    if (!shown) return
    shown = false
    const after = new Map(inlineCount.value)
    const count = (after.get(toolCallId) ?? 1) - 1
    if (count > 0) after.set(toolCallId, count)
    else after.delete(toolCallId)
    inlineCount.value = after
  }
}

/**
 * Whether the chat a card sits in is on screen. Home's pane stays mounted behind a file's tab,
 * so it provides false while a file is in front; the editor's chat is on screen while mounted.
 */
export const ASKS_ON_SCREEN: InjectionKey<Readonly<Ref<boolean>>> = Symbol('asks-on-screen')
