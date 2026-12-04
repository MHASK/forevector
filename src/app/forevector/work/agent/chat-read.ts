/**
 * Forevector: what an agent run's chat says, read for its task (plan section 6): the tool it is on,
 * its last message, and the pages and layers its calls named.
 */
import type { Chat } from '@ai-sdk/vue'
import type { UIMessage } from 'ai'

import { isRecord } from '@open-pencil/std/records'

import type { EditorStore } from '@/app/editor/session'

import type { RunChange } from '../types'

/** At most this many pages and layers a run reports as changed. */
const CHANGES_KEPT = 50

/** The label of the tool the agent is on: the last call still running in its reply. */
export function currentStep(chat: Chat<UIMessage>): string | null {
  const reply = chat.messages.findLast((message) => message.role === 'assistant')
  if (!reply) return null
  for (let index = reply.parts.length - 1; index >= 0; index--) {
    const part = reply.parts[index]
    if (!part.type.startsWith('tool-') && part.type !== 'dynamic-tool') continue
    const name =
      part.type === 'dynamic-tool' ? (part as { toolName: string }).toolName : part.type.slice(5)
    return name.replaceAll('_', ' ')
  }
  return null
}

export function replyText(chat: Chat<UIMessage>): string {
  const reply = chat.messages.findLast((message) => message.role === 'assistant')
  const text = reply?.parts.findLast((part) => part.type === 'text')
  return text && 'text' in text ? text.text.trim() : ''
}

/** The pages and layers the run's calls name, as a teammate reads them without the file. */
export function changesOf(store: EditorStore, chat: Chat<UIMessage>): RunChange[] {
  const changes = new Map<string, RunChange>()
  const reply = chat.messages.findLast((message) => message.role === 'assistant')
  for (const part of reply?.parts ?? []) {
    if (!('output' in part) || !part.output || typeof part.output !== 'object') continue
    const output = part.output as { id?: unknown; results?: unknown }
    const ids = [
      output.id,
      ...(Array.isArray(output.results)
        ? output.results.map((item: unknown) => (isRecord(item) ? item.id : undefined))
        : [])
    ].filter((id): id is string => typeof id === 'string')
    for (const id of ids) {
      const node = store.graph.getNode(id)
      if (!node || changes.has(id)) continue
      const page = node.type === 'CANVAS'
      changes.set(id, {
        kind: page ? 'page' : 'node',
        id,
        ...(!page && { pageId: pageOf(store, id) }),
        label: node.name || id
      })
    }
  }
  return [...changes.values()].slice(0, CHANGES_KEPT)
}

function pageOf(store: EditorStore, id: string): string | undefined {
  let node = store.graph.getNode(id)
  while (node && node.type !== 'CANVAS')
    node = node.parentId ? store.graph.getNode(node.parentId) : undefined
  return node?.id
}
