import { useLocalStorage } from '@vueuse/core'
import { ref, type Ref } from 'vue'

import {
  AI_PROVIDERS,
  IS_BROWSER,
  providerKind,
  type AIProviderDef
} from '@open-pencil/core/constants'

import type { AIModelConnection, AIModelProfile, AIModelProfileId } from '@/app/ai/models/types'

/**
 * Forevector: the composer's model picker as Aura's (aura-shell `chat/model/catalogOptions.ts`,
 * `lib/modelLoadout.ts`): every model the chat can run on is one row, keyed by its connection and
 * model, so the loadout the picker shows, reorders and saves is one list of those keys. The
 * loadout leads, in its own order, with ⌘1 to ⌘5; the rest of the catalog follows.
 *
 * The rows are the chat's models (each Design-capable profile) and, for each API connection, the
 * models its provider's bundled catalog lists that take tools, so a key added once offers all its
 * models. Nothing is fetched: the catalog ships with the app.
 */
export interface ModelPickerRow {
  /** `<connection id>:<model id>`; an agent that picks its own model has an empty model id. */
  id: string
  name: string
  /** Who runs it, as the row's second word and its search text. */
  provider: string
  /** The saved profile the row is, or null for a catalog model not yet picked. */
  profileId: AIModelProfileId | null
  connectionId: string
  modelID: string
  /** A coding agent, which sets its own effort. */
  agent: boolean
}

/** ⌘1 to ⌘5 pick the loadout's first five rows. */
export const LOADOUT_CHORD_SLOTS = 5

/** Under three rows in the loadout, the menu offers "Add models" (Aura's `visibleIds.length < 3`). */
export const LOADOUT_ADD_BELOW = 3

export function modelRowKey(connectionId: string, modelID: string): string {
  return `${connectionId}:${modelID}`
}

/** The model a profile runs, or '' for an agent left to choose its own. */
function profileModel(profile: AIModelProfile): string {
  return profile.customModelID || profile.modelID
}

export function modelPickerRows(options: {
  profiles: readonly AIModelProfile[]
  connections: readonly AIModelConnection[]
  providerName: (providerID: string) => string
  providers?: readonly AIProviderDef[]
}): ModelPickerRow[] {
  const { profiles, connections, providerName, providers = AI_PROVIDERS } = options
  const rows = new Map<string, ModelPickerRow>()
  const byConnection = new Map(connections.map((connection) => [connection.id, connection]))
  for (const profile of profiles) {
    const connection = byConnection.get(profile.connectionId)
    if (!connection) continue
    const agent = providerKind(connection.providerID) !== 'api'
    const modelID = agent ? '' : profileModel(profile)
    const id = modelRowKey(connection.id, modelID)
    if (rows.has(id)) continue
    rows.set(id, {
      id,
      name: profile.name,
      provider: providerName(connection.providerID),
      profileId: profile.id,
      connectionId: connection.id,
      modelID,
      agent
    })
  }
  for (const connection of connections) {
    if (providerKind(connection.providerID) !== 'api') continue
    const provider = providers.find((definition) => definition.id === connection.providerID)
    for (const model of provider?.models ?? []) {
      if (model.status === 'deprecated') continue
      if (model.capabilities && !model.capabilities.includes('tools')) continue
      const id = modelRowKey(connection.id, model.id)
      if (rows.has(id)) continue
      rows.set(id, {
        id,
        name: model.name,
        provider: providerName(connection.providerID),
        profileId: null,
        connectionId: connection.id,
        modelID: model.id,
        agent: false
      })
    }
  }
  return [...rows.values()]
}

/** The loadout's keys that name a row now, in the loadout's order. */
export function resolveLoadout(
  order: readonly string[],
  rows: readonly Pick<ModelPickerRow, 'id'>[]
): string[] {
  const ids = new Set(rows.map((row) => row.id))
  return order.filter((key, index) => ids.has(key) && order.indexOf(key) === index)
}

/** The rows in the menu's order: the loadout first, with its chords, then the rest. */
export function orderedRows<T extends Pick<ModelPickerRow, 'id'>>(
  rows: readonly T[],
  loadout: readonly string[]
): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const lead = loadout.flatMap((id) => byId.get(id) ?? [])
  return [...lead, ...rows.filter((row) => !loadout.includes(row.id))]
}

/** The loadout slot ⌘`slot` picks, or null past the loadout or the five chords. */
export function loadoutSlotKey(loadout: readonly string[], slot: number): string | null {
  if (slot < 1 || slot > LOADOUT_CHORD_SLOTS) return null
  return loadout[slot - 1] ?? null
}

/** `ids` with `from` moved to where `to` is. */
export function moveRow(ids: readonly string[], from: string, to: string): string[] {
  const next = [...ids]
  const a = next.indexOf(from)
  const b = next.indexOf(to)
  if (a === -1 || b === -1 || a === b) return next
  next.splice(a, 1)
  next.splice(b, 0, from)
  return next
}

/**
 * The stored loadout after the picker reorders the rows it shows: the shown entries take the new
 * order, and entries for models not available right now keep their place at the end.
 */
export function reorderedLoadout(stored: readonly string[], ids: readonly string[]): string[] {
  const shown = ids.filter((id) => stored.includes(id))
  return [...shown, ...stored.filter((id) => !shown.includes(id))]
}

/**
 * The stored loadout after "Add models" checks or clears a row: the rows it now shows, in order,
 * then the entries it cannot show (a connection removed for now) kept after them.
 */
export function shownLoadout(
  stored: readonly string[],
  ids: readonly string[],
  rows: readonly Pick<ModelPickerRow, 'id'>[]
): string[] {
  const known = new Set(rows.map((row) => row.id))
  const shown = ids.filter((id) => known.has(id))
  return [...shown, ...stored.filter((id) => !known.has(id) && !shown.includes(id))]
}

/** Whether a row matches the search, by its name and who runs it (Aura's filter). */
export function matchesModelQuery(row: Pick<ModelPickerRow, 'name' | 'provider'>, query: string) {
  return `${row.name} ${row.provider}`.toLowerCase().includes(query.trim().toLowerCase())
}

const STORAGE_KEY = 'forevector:model-loadout'

/** The rows the person keeps in the menu, in their order, on this device. */
export const modelLoadout: Ref<string[]> = IS_BROWSER
  ? useLocalStorage<string[]>(STORAGE_KEY, [], { writeDefaults: false })
  : ref<string[]>([])
