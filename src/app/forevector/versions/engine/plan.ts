/**
 * Forevector: the parts of a merge plan: what a piece needs merged with it, how a resolution
 * trims it, and the order steps are written in.
 */
import type { SharedStyleKind, Variable } from '@open-pencil/scene-graph'
import { SHARED_STYLE_FIELDS, sharedStyleRefKey } from '@open-pencil/scene-graph/shared-styles'

import { entryOf, isEncodedObject } from './codec'
import { keepMembers } from './diff/linked'
import type {
  ChangeSet,
  ConflictChoice,
  EncodedValue,
  MergeOp,
  MergeReason,
  MergeSelection,
  MergeStep,
  Piece,
  PieceReplay,
  UnresolvedConflict
} from './types'

const STYLE_REF_KEYS = Object.keys(SHARED_STYLE_FIELDS).map((kind) =>
  sharedStyleRefKey(kind as SharedStyleKind)
)

const EFFECT_REASON: Record<string, MergeReason> = {
  instance: 'component',
  variable: 'variable',
  style: 'style',
  layout: 'parent'
}

export interface Why {
  reason: MergeReason
  neededBy: string | null
  note: string
}

export function opOf(piece: Piece, replay: PieceReplay): MergeOp {
  if (piece.status === 'added' || piece.deletedOn === 'main') return 'create'
  if (piece.status === 'deleted') return 'delete'
  if (!replay.fields && !replay.variable && !replay.collection && replay.place) return 'move'
  return 'update'
}

function nonEmpty(value: EncodedValue | undefined): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

function boundVariableIds(fields: Record<string, EncodedValue>): string[] {
  const bound = entryOf(fields, 'boundVariables')
  if (bound === undefined || !isEncodedObject(bound)) return []
  return Object.values(bound).filter((id): id is string => typeof id === 'string')
}

function aliasIds(variable: Variable | null | undefined): string[] {
  if (!variable) return []
  return Object.values(variable.valuesByMode).flatMap((value) =>
    typeof value === 'object' && 'aliasId' in value ? [value.aliasId] : []
  )
}

/** The ids a piece's branch state points at: variables bound, styles used, its main components. */
export function referencesOf(piece: Piece): {
  variables: string[]
  styles: string[]
  components: string[]
} {
  const fields = piece.replay.node?.fields ?? piece.replay.fields ?? {}
  const layers = [fields, ...(piece.replay.subtree ?? []).map((layer) => layer.fields)]
  return {
    variables: [...layers.flatMap(boundVariableIds), ...aliasIds(piece.replay.variable)],
    styles: layers.flatMap((layer) =>
      STYLE_REF_KEYS.flatMap((key) => nonEmpty(entryOf(layer, key)) ?? [])
    ),
    components: layers.flatMap((layer) => nonEmpty(entryOf(layer, 'componentId')) ?? [])
  }
}

/** Indexes of a change set the planner looks pieces up by. */
export class PieceIndex {
  readonly byId: Map<string, Piece>
  readonly byStyleId = new Map<string, Piece>()
  readonly children = new Map<string, Piece[]>()

  constructor(readonly changeSet: ChangeSet) {
    this.byId = new Map(changeSet.pieces.map((piece) => [piece.id, piece]))
    for (const piece of changeSet.pieces) {
      if (piece.styleId) this.byStyleId.set(piece.styleId, piece)
      if (!piece.parentId) continue
      const list = this.children.get(piece.parentId)
      if (list) list.push(piece)
      else this.children.set(piece.parentId, [piece])
    }
  }
}

/** The picked pieces and everything they need, each with why it is in the merge. */
export class Selection {
  readonly reasons = new Map<string, Why>()
  private readonly queue: string[] = []

  constructor(private readonly index: PieceIndex) {}

  include(id: string, why: Why): void {
    if (this.reasons.has(id) || !this.index.byId.has(id)) return
    this.reasons.set(id, why)
    this.queue.push(id)
  }

  pick(selection: MergeSelection): void {
    const { changeSet } = this.index
    if (!selection.pieces && !selection.frames) {
      for (const piece of changeSet.pieces) this.include(piece.id, picked())
    }
    for (const id of selection.pieces ?? []) this.include(id, picked())
    for (const frameId of selection.frames ?? []) this.pickFrame(frameId)
  }

  /** Every piece of a frame, and the causes of effects that reach it. */
  private pickFrame(frameId: string): void {
    const { changeSet, byId } = this.index
    const frame = changeSet.frames.find((item) => item.id === frameId)
    if (!frame) return
    for (const id of frame.pieceIds) {
      this.include(id, { reason: 'in-frame', neededBy: null, note: `In ${frame.name}` })
    }
    for (const effect of changeSet.effects) {
      if (!effect.frames.some((item) => item.frameId === frameId)) continue
      const cause = byId.get(effect.causeId)
      this.include(effect.causeId, {
        reason: EFFECT_REASON[effect.kind] ?? 'parent',
        neededBy: frameId,
        note: `Needed by ${frame.name}: ${cause?.name ?? 'a change'} reaches it`
      })
    }
  }

  /** Follows dependencies until nothing new is needed. */
  close(): void {
    for (let id = this.queue.shift(); id !== undefined; id = this.queue.shift()) {
      const piece = this.index.byId.get(id)
      if (piece) this.followNeeds(piece)
    }
  }

  private need(piece: Piece, other: Piece | undefined, reason: MergeReason, what: string): void {
    if (!other || other.status === 'deleted') return
    this.include(other.id, {
      reason,
      neededBy: piece.id,
      note: `Needed by ${piece.pathText}: ${what} ${other.name}`
    })
  }

  private followNeeds(piece: Piece): void {
    const { byId } = this.index
    const placed =
      piece.status === 'added' || piece.status === 'moved' || piece.deletedOn === 'main'
    const parent = placed ? byId.get(piece.replay.place?.parentId ?? '') : undefined
    if (parent?.status === 'added') this.need(piece, parent, 'parent', 'goes in')
    const collection = byId.get(piece.replay.variable?.collectionId ?? '')
    if (collection?.status === 'added') this.need(piece, collection, 'collection', 'belongs to')
    this.needReferences(piece)
    this.takeChildren(piece)
  }

  /** Variables, styles and main components the piece points at that main does not have. */
  private needReferences(piece: Piece): void {
    const { byId, byStyleId } = this.index
    const refs = referencesOf(piece)
    for (const variable of refs.variables.map((id) => byId.get(id))) {
      if (variable?.status === 'added' || variable?.deletedOn === 'main') {
        this.need(piece, variable, 'variable', 'uses')
      }
    }
    for (const style of refs.styles.map((id) => byStyleId.get(id))) {
      if (style?.status === 'added') this.need(piece, style, 'style', 'uses')
    }
    for (const component of refs.components.map((id) => byId.get(id))) {
      if (component?.status === 'added')
        this.need(piece, component, 'component', 'is an instance of')
    }
  }

  /** An added or deleted layer takes its added or deleted layers inside with it. */
  private takeChildren(piece: Piece): void {
    if (piece.status !== 'added' && piece.status !== 'deleted') return
    for (const child of this.index.children.get(piece.id) ?? []) {
      if (child.status !== piece.status) continue
      this.include(child.id, { reason: 'child', neededBy: piece.id, note: `Inside ${piece.name}` })
    }
  }
}

function picked(): Why {
  return { reason: 'picked', neededBy: null, note: 'Picked' }
}

function choiceFor(
  resolutions: MergeSelection['resolutions'],
  pieceId: string,
  key: string | null
): ConflictChoice | null {
  const entry = resolutions ? entryOf(resolutions, pieceId) : undefined
  if (entry === undefined) return null
  if (typeof entry === 'string') return entry
  return key === null ? null : (entryOf(entry, key) ?? null)
}

/** A replay without the fields main keeps, and without the move when main keeps the place. */
export function withoutKeys(replay: PieceReplay, keys: readonly string[]): PieceReplay {
  const next: PieceReplay = { ...replay }
  if (replay.fields) {
    const fields: Record<string, EncodedValue> = {}
    for (const [key, value] of Object.entries(replay.fields)) {
      if (!keys.includes(key)) fields[key] = value
    }
    next.fields = fields
  }
  if (replay.absent) next.absent = replay.absent.filter((key) => !keys.includes(key))
  if (keys.includes('parent') || keys.includes('page')) delete next.place
  return next
}

/** A piece after its conflict resolutions: what it writes, or why it is left out. */
export type Resolved =
  | { kind: 'write'; replay: PieceReplay; keys: string[] }
  | { kind: 'skip' }
  | { kind: 'open'; conflict: UnresolvedConflict }

export function resolvePiece(piece: Piece, resolutions: MergeSelection['resolutions']): Resolved {
  const keys = piece.properties.map((row) => row.key)
  if (piece.conflict === 'edit-delete') {
    const choice = choiceFor(resolutions, piece.id, null)
    if (!choice)
      return { kind: 'open', conflict: { pieceId: piece.id, kind: 'edit-delete', keys: [] } }
    return choice === 'main' ? { kind: 'skip' } : { kind: 'write', replay: piece.replay, keys }
  }
  if (piece.conflict !== 'property') return { kind: 'write', replay: piece.replay, keys }
  const open = piece.conflictKeys.filter((key) => !choiceFor(resolutions, piece.id, key))
  if (open.length > 0) {
    return { kind: 'open', conflict: { pieceId: piece.id, kind: 'property', keys: open } }
  }
  const kept = piece.conflictKeys.filter((key) => choiceFor(resolutions, piece.id, key) === 'main')
  if (kept.length === 0) return { kind: 'write', replay: piece.replay, keys }
  const left = keys.filter((key) => !kept.includes(key))
  if (left.length === 0) return { kind: 'skip' }
  // A line kept as main's keeps the fields that follow it too (the corners under its radius).
  const fields = piece.properties.flatMap((row) =>
    kept.includes(row.key) ? [row.key, ...(row.mirrored ?? [])] : []
  )
  const replay = keepMembers(withoutKeys(piece.replay, fields), piece.properties, kept)
  return { kind: 'write', replay, keys: left }
}

/** Write order: records, then pages before the styles that live on one, then layers. */
const KIND_RANK: Record<MergeStep['kind'], number> = {
  collection: 0,
  variable: 1,
  page: 2,
  style: 3,
  component: 4,
  variant: 4,
  layer: 4
}
const FIRST_LAYER_RANK = 2

/**
 * Records first (collections, variables), then pages, styles and layers in document order,
 * parents before children; deletes last, children before parents, records removed after layers.
 */
export function orderSteps(steps: readonly MergeStep[]): MergeStep[] {
  const stable = (list: readonly MergeStep[]) =>
    list
      .map((step, index) => ({ step, index }))
      .sort((a, b) => KIND_RANK[a.step.kind] - KIND_RANK[b.step.kind] || a.index - b.index)
      .map((item) => item.step)
  const writes = steps.filter((step) => step.op !== 'delete')
  const deletes = steps.filter((step) => step.op === 'delete')
  const layerDeletes = deletes.filter((step) => KIND_RANK[step.kind] >= FIRST_LAYER_RANK).reverse()
  const recordDeletes = stable(deletes.filter((step) => KIND_RANK[step.kind] < FIRST_LAYER_RANK))
  return [...stable(writes), ...layerDeletes, ...recordDeletes.reverse()]
}
