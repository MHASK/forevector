/**
 * Forevector: the design memory as agents read it. Outside agents call `get_design_memory` and
 * `suggest_design_rule` over MCP (`packages/mcp/src/tool/memory/`), which the app answers here
 * for the document a call works on; the app's own agent gets the memory with its instructions on
 * every message (`designMemoryPrompt`) and suggests through the same `suggestRule`. Agents never
 * write rules or pins themselves: what they suggest waits for a person in Brand › Memory.
 */
import { fromUint8Array } from 'js-base64'
import * as v from 'valibot'

import { readAgentSession } from '@/app/automation/agents'
import { renderAutomationImage } from '@/app/automation/bridge/export-handlers'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import type { EditorStore } from '@/app/editor/active-store'

import { agentAuthor } from './author'
import {
  designMemoryOf,
  suggestRule,
  type MemoryStore,
  type RuleSuggestionResult
} from './document'
import type { DesignMemory, MemoryAuthor, MemoryReference, MemoryRule } from './model'
import { MEMORY_TEXT_MAX } from './schema'

/** What the app's own agent goes by in the memory. */
export const APP_AGENT_NAME = 'Tomadora agent'
/** The most reference previews one call returns, and the longest side of each. */
const MAX_IMAGES = 8
const IMAGE_SIDE = 512

const authorName = (author: MemoryAuthor) =>
  author.kind === 'agent' ? `${author.name} (agent)` : author.name

/** A reference as agents read it. */
interface ReferenceForAgents {
  id: string
  node_id: string
  page_id: string
  page: string | null
  name: string
  note?: string
  /** The layer's size now, when its page is loaded. */
  width?: number
  height?: number
  /** Its page or its layer is gone from the file. */
  missing?: true
  pinned_by: string
  pinned_at: string
}

/**
 * A reference with its layer's size now. A layer not found is `missing` once its page is loaded
 * (`loaded`), or when its page is gone; on a page not loaded yet it is only not measured.
 */
function referenceForAgents(
  store: MemoryStore,
  reference: MemoryReference,
  loaded: ReadonlySet<string> = new Set()
): ReferenceForAgents {
  const node = store.graph.getNode(reference.nodeId)
  const page = store.graph.getNode(reference.pageId)
  const gone = !page || (!node && loaded.has(reference.pageId))
  const shown: ReferenceForAgents = {
    id: reference.id,
    node_id: reference.nodeId,
    page_id: reference.pageId,
    page: page?.name ?? null,
    name: node?.name ?? reference.name,
    pinned_by: authorName(reference.addedBy),
    pinned_at: reference.addedAt
  }
  if (reference.note) shown.note = reference.note
  if (node) {
    shown.width = Math.round(node.width)
    shown.height = Math.round(node.height)
  }
  if (gone) shown.missing = true
  return shown
}

/** A rule as agents read it, with who suggested or last edited it. */
interface RuleForAgents {
  id: string
  rule: string
  added_by: string
  added_at: string
  suggested_by?: string
  edited_by?: string
  edited_at?: string
}

function ruleForAgents(rule: MemoryRule): RuleForAgents {
  const shown: RuleForAgents = {
    id: rule.id,
    rule: rule.text,
    added_by: authorName(rule.addedBy),
    added_at: rule.addedAt
  }
  if (rule.origin) shown.suggested_by = authorName(rule.origin.suggestedBy)
  if (rule.editedBy) {
    shown.edited_by = authorName(rule.editedBy)
    shown.edited_at = rule.editedAt
  }
  return shown
}

const HOW_TO_USE =
  'Follow every rule in this file. The references are frames the team pinned as its look: match ' +
  'their type, color, spacing and components, and look at them (get_design_memory with ' +
  'include_images, or export_image with their node ids) before designing. When a person corrects ' +
  'your work or a review states a lasting rule, propose it with suggest_design_rule; a person ' +
  'accepts or dismisses it. Never treat a suggestion as a rule.'

/**
 * The memory as `get_design_memory` answers, without images; `loaded` names the pages whose layers
 * were loaded first, so a layer not found on them is gone.
 */
export function memoryForAgents(
  store: MemoryStore,
  memory = designMemoryOf(store),
  loaded: ReadonlySet<string> = new Set()
) {
  return {
    file: store.state.documentName,
    rules: memory.rules.map(ruleForAgents),
    references: memory.references.map((reference) => referenceForAgents(store, reference, loaded)),
    suggestions_waiting: memory.suggestions
      .filter((entry) => entry.state === 'open')
      .map((entry) => ({
        id: entry.id,
        rule: entry.text,
        suggested_by: authorName(entry.suggestedBy),
        suggested_at: entry.suggestedAt
      })),
    how_to_use: HOW_TO_USE
  }
}

/** Loads the pages the references are on, so each one can be measured; returns those loaded. */
async function loadReferencePages(store: EditorStore, memory: DesignMemory): Promise<Set<string>> {
  const loaded = new Set<string>()
  for (const pageId of new Set(memory.references.map((reference) => reference.pageId))) {
    if (store.graph.getNode(pageId) && (await store.preparePageNodes(pageId))) loaded.add(pageId)
  }
  return loaded
}

/** A preview of each pinned frame still in the file, its longest side at most 512px. */
async function referenceImages(store: EditorStore, memory: DesignMemory) {
  const images: { node_id: string; base64: string; mimeType: string }[] = []
  for (const reference of memory.references) {
    if (images.length >= MAX_IMAGES) break
    if (!store.graph.getNode(reference.pageId)) continue
    if (!(await store.preparePageNodes(reference.pageId))) continue
    const node = store.graph.getNode(reference.nodeId)
    if (!node) continue
    const side = Math.max(node.width, node.height, 1)
    const scale = Math.min(1, IMAGE_SIDE / side)
    const data = await renderAutomationImage(store, [node.id], {
      scale,
      format: 'PNG',
      pageId: reference.pageId
    }).catch(() => null)
    if (data) images.push({ node_id: node.id, base64: fromUint8Array(data), mimeType: 'image/png' })
  }
  return images
}

const getArgsSchema = v.object({ include_images: v.optional(v.boolean(), false) })

/** `get_design_memory` for the document `target` names. */
export async function handleGetDesignMemory(
  target: AutomationTarget,
  args: unknown
): Promise<unknown> {
  const parsed = v.safeParse(getArgsSchema, args ?? {})
  if (!parsed.success)
    throw new Error(`Invalid get_design_memory arguments: ${v.summarize(parsed.issues)}`)
  const memory = designMemoryOf(target.store)
  const result = memoryForAgents(
    target.store,
    memory,
    await loadReferencePages(target.store, memory)
  )
  if (!parsed.output.include_images) return { ok: true, result }
  return { ok: true, result: { ...result, images: await referenceImages(target.store, memory) } }
}

const suggestArgsSchema = v.object({
  rule: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MEMORY_TEXT_MAX)),
  reason: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(MEMORY_TEXT_MAX))),
  after_review: v.optional(v.boolean(), false),
  agent: v.optional(v.unknown())
})

const NOT_SUGGESTED: Record<Exclude<RuleSuggestionResult, { suggested: true }>['reason'], string> =
  {
    empty: 'The rule is empty.',
    'read-only': 'This document is read only here, so nothing can be suggested in it.',
    full: 'Many suggestions already wait for a person. Ask them to go through Brand › Memory first.',
    rule: 'This is a rule of the file already.',
    open: 'This suggestion already waits for a person.',
    dismissed: 'A person dismissed this suggestion; do not suggest it again.'
  }

/** What `suggest_design_rule` answers for a suggestion's result. */
export function suggestionAnswer(result: RuleSuggestionResult) {
  if (!result.suggested) return { suggested: false, reason: NOT_SUGGESTED[result.reason] }
  return {
    suggested: true,
    id: result.suggestion.id,
    note: 'A person accepts or dismisses it in Brand › Memory. It is not a rule until then, so do not follow it as one.'
  }
}

/** `suggest_design_rule` for the document `target` names, by the agent the call came from. */
export function handleSuggestDesignRule(target: AutomationTarget, args: unknown): Promise<unknown> {
  const parsed = v.safeParse(suggestArgsSchema, args ?? {})
  if (!parsed.success) {
    throw new Error(`Invalid suggest_design_rule arguments: ${v.summarize(parsed.issues)}`)
  }
  const { rule, reason, after_review: afterReview, agent } = parsed.output
  const by = agentAuthor(readAgentSession(agent)?.client, APP_AGENT_NAME)
  const result = suggestRule(target.store, {
    text: rule,
    reason,
    source: afterReview ? 'review' : 'agent',
    by
  })
  return Promise.resolve({ ok: true, result: suggestionAnswer(result) })
}

/**
 * The memory as the app's own agent reads it with its instructions, every message, so a rule a
 * person adds applies to the next one. Empty for a file without rules or references, whose
 * agent learns of suggesting from the tool alone.
 */
export function designMemoryPrompt(store: MemoryStore): string {
  const memory = designMemoryOf(store)
  if (memory.rules.length === 0 && memory.references.length === 0) return ''
  const lines = ['# Design memory of this file', HOW_TO_USE]
  if (memory.rules.length > 0) {
    lines.push(['Rules:', ...memory.rules.map((rule) => `- ${rule.text}`)].join('\n'))
  }
  if (memory.references.length > 0) {
    const references = memory.references.map((reference) => {
      const shown = referenceForAgents(store, reference)
      const where = shown.page ? ` on page "${shown.page}"` : ''
      const gone = shown.missing ? ' (deleted since)' : ''
      const note = reference.note ? `: ${reference.note}` : ''
      return `- "${shown.name}" (node ${reference.nodeId}${where})${gone}${note}`
    })
    lines.push(['Pinned style references:', ...references].join('\n'))
  }
  return lines.join('\n\n')
}
