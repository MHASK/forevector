/**
 * Forevector: layers, components, styles and pages as pieces.
 *
 * Each changed field of a layer is sorted into one of:
 * - noise (collapsed state, a top-level layer's canvas position): dropped;
 * - bookkeeping (override records, derived geometry): merged with the piece, never listed;
 * - an effect: what its component, style, variable or layout parent gave it (`effects.ts`);
 * - a cause: one property line.
 * A layer with causes, or one added, deleted, moved or reordered, is a piece.
 */
import { encodedEqual, entryOf } from '../codec'
import {
  BOOKKEEPING_FIELDS,
  NOISE_FIELDS,
  fieldLabel,
  isPropertyField,
  propertyGroup
} from '../fields'
import { describeLayerValue } from '../labels'
import type {
  EffectKind,
  EncodedValue,
  Piece,
  PieceKind,
  PieceReplay,
  PieceStatus,
  SnapshotNode
} from '../types'
import { EffectClassifier, POSITION_KEYS, stringOf } from './effects'
import { foldLinked, type Folded } from './linked'
import { finishPiece, makeProperty, type PieceDraft, type SideName } from './pieces'
import { changedFields, fieldOf, isSetField, type Side } from './side'
import { orderIsNudge, placeIn, reorderedChildren, subtreeOf } from './tree'

export interface LayerContext {
  base: Side
  main: Side
  branch: Side
  twoWay: boolean
  /** Variable id → the variable or collection pieces that changed what it resolves to. */
  variableCauses: ReadonlyMap<string, ReadonlySet<string>>
}

/** A layer changed as an effect: where, and what caused it once causes are known. */
export interface EffectHit {
  layerId: string
  frameId: string | null
  kind: EffectKind
  /** The cause's piece id; null for `layout`, whose cause is the layout parent's. */
  causeId: string | null
  layoutParentId: string | null
}

export interface LayerResult {
  pieces: Piece[]
  hits: EffectHit[]
}

interface Delta {
  id: string
  b: SnapshotNode | undefined
  r: SnapshotNode | undefined
  keys: string[]
  parentChanged: boolean
  pageChanged: boolean
  reordered: boolean
}

/** A modified layer's changed fields, sorted. */
interface Sorted {
  causes: string[]
  bookkeeping: string[]
}

type PropertyRow = ReturnType<typeof makeProperty>

const TRANSFORM_KEYS: ReadonlySet<string> = new Set(['x', 'y', 'rotation'])
const NUDGE_PX = 1

function styleIdOf(node: SnapshotNode): string | null {
  if (fieldOf(node, 'sharedStyleType') === null) return null
  const source = fieldOf(node, 'source')
  if (
    source === undefined ||
    source === null ||
    typeof source !== 'object' ||
    Array.isArray(source)
  )
    return null
  return stringOf(source.id)
}

function pieceKindOf(side: Side, node: SnapshotNode): PieceKind {
  if (side.isPage(node.id)) return 'page'
  if (styleIdOf(node)) return 'style'
  if (node.type === 'COMPONENT') {
    return side.node(node.parentId)?.type === 'COMPONENT_SET' ? 'variant' : 'component'
  }
  return node.type === 'COMPONENT_SET' ? 'component' : 'layer'
}

function delta(
  b: SnapshotNode | undefined,
  r: SnapshotNode | undefined,
  keys: string[] = []
): Delta {
  const id = (r ?? b)?.id ?? ''
  const moved = !b || !r || b.parentId !== r.parentId
  return {
    id,
    b,
    r,
    keys,
    parentChanged: moved,
    pageChanged: !b || !r || b.pageId !== r.pageId,
    reordered: false
  }
}

export class LayerDiff {
  private readonly deltas = new Map<string, Delta>()
  private readonly hits: EffectHit[] = []
  private readonly effects: EffectClassifier
  /** Layers whose only changes are bookkeeping, by id: written with pieces inside them. */
  private readonly bookkeepingOnly = new Map<string, Record<string, EncodedValue>>()

  constructor(private readonly ctx: LayerContext) {
    this.effects = new EffectClassifier(ctx.base, ctx.branch, ctx.variableCauses)
  }

  run(): LayerResult {
    this.collectDeltas()
    const pieces: Piece[] = []
    for (const item of this.deltas.values()) {
      const piece = this.pieceOf(item)
      if (piece) pieces.push(piece)
    }
    this.attachBookkeeping(pieces)
    return { pieces, hits: this.hits }
  }

  // -- Deltas ------------------------------------------------------------------------------

  private collectDeltas(): void {
    const { base, branch } = this.ctx
    const rootId = branch.snap.rootId
    const reordered: Array<[SnapshotNode, SnapshotNode]> = []
    for (const [id, r] of Object.entries(branch.snap.nodes)) {
      if (id === rootId) continue
      const b = entryOf(base.snap.nodes, id)
      if (!b) {
        this.deltas.set(id, delta(undefined, r))
        continue
      }
      const keys = changedFields(b, r)
      const item = delta(b, r, keys)
      if (keys.length > 0 || item.parentChanged || item.pageChanged) this.deltas.set(id, item)
      if (r.childIds.length > 1 && !encodedEqual(b.childIds, r.childIds)) reordered.push([b, r])
    }
    // After every layer's own delta, so a reorder marks the delta it belongs to.
    for (const [b, r] of reordered) this.markReordered(r.id, b, r)
    for (const [id, b] of Object.entries(base.snap.nodes)) {
      if (id !== rootId && !Object.hasOwn(branch.snap.nodes, id))
        this.deltas.set(id, delta(b, undefined))
    }
  }

  /** The children of a parent whose order among the rest changed get a reordered delta. */
  private markReordered(parentId: string, b: SnapshotNode, r: SnapshotNode): void {
    const { base, branch } = this.ctx
    const stayed = b.childIds.filter((child) => base.node(child)?.parentId === parentId)
    for (const moved of reorderedChildren(stayed, r.childIds)) {
      const existing = this.deltas.get(moved)
      if (existing) {
        existing.reordered = !existing.parentChanged
        continue
      }
      const mb = base.node(moved)
      const mr = branch.node(moved)
      if (!mb || !mr || mb.parentId !== mr.parentId) continue
      this.deltas.set(moved, { ...delta(mb, mr, changedFields(mb, mr)), reordered: true })
    }
  }

  // -- Pieces ------------------------------------------------------------------------------

  private pieceOf(item: Delta): Piece | null {
    if (item.r && !item.b) return this.addedPiece(item.r)
    if (item.b && !item.r) return this.deletedPiece(item.b)
    if (item.b && item.r) return this.modifiedPiece(item, item.b, item.r)
    return null
  }

  private describer(id: string) {
    return (key: string) => (value: EncodedValue | undefined, sideName: SideName) => {
      const side = this.ctx[sideName]
      const node = side.node(id)
      return describeLayerValue(key, value, (other) => fieldOf(node, other), side.names)
    }
  }

  private frameIdOf(id: string): string | null {
    return this.ctx.branch.node(id) ? this.ctx.branch.frameOf(id) : this.ctx.base.frameOf(id)
  }

  private hit(
    layerId: string,
    kind: EffectKind,
    causeId: string | null,
    layoutParentId: string | null = null
  ) {
    this.hits.push({ layerId, frameId: this.frameIdOf(layerId), kind, causeId, layoutParentId })
  }

  private draftOf(side: Side, node: SnapshotNode) {
    const name = side.name(node.id) ?? ''
    const kind = pieceKindOf(side, node)
    return {
      id: node.id,
      kind,
      name,
      nodeType: node.type,
      path: kind === 'style' ? ['Styles', ...name.split('/')] : side.pathOf(node.id),
      pageId: node.pageId,
      frameId: kind === 'page' || kind === 'style' ? null : side.frameOf(node.id),
      parentId: kind === 'page' ? null : node.parentId,
      styleId: kind === 'style' ? styleIdOf(node) : null
    } satisfies Partial<PieceDraft>
  }

  /** Whether `key` on this layer is a property line: not noise, not bookkeeping, not canvas place. */
  private listed(side: Side, node: SnapshotNode, key: string): boolean {
    return isPropertyField(key) && !(POSITION_KEYS.has(key) && side.isTopLevel(node))
  }

  /**
   * Whether a layer added or deleted inside an instance comes with it: with the instance itself,
   * or from its component's layer added or deleted alongside (an effect).
   */
  private comesWithInstance(own: Side, other: Side, node: SnapshotNode): boolean {
    const instance = own.ancestorOfType(node.id, 'INSTANCE')
    if (!instance) return false
    if (!other.node(instance.id)) return true
    const sourceId = stringOf(fieldOf(node, 'componentId'))
    if (sourceId && !other.node(sourceId)) {
      this.hit(node.id, 'instance', sourceId)
      return true
    }
    return false
  }

  /** Rows for every set property of a layer that exists on one side only. */
  private oneSidedRows(side: Side, node: SnapshotNode, added: boolean): PropertyRow[] {
    const describe = this.describer(node.id)
    const m = this.ctx.main.node(node.id)
    const keys = Object.keys(node.fields).filter((key) => this.listed(side, node, key))
    const sides = added
      ? { base: undefined, main: undefined, branch: node }
      : { base: node, main: m, branch: undefined }
    const folded = foldLinked(keys, sides, fieldLabel)
    const rows = folded.rest.map((key) =>
      makeProperty(
        {
          key,
          base: added ? undefined : node.fields[key],
          main: added ? undefined : fieldOf(m, key),
          branch: added ? node.fields[key] : undefined,
          baseSet: !added,
          branchSet: added,
          mainHas: !added && m !== undefined,
          describe: describe(key),
          conflicts: false,
          mirrored: folded.mirrors.get(key)
        },
        this.ctx.twoWay
      )
    )
    return inKeyOrder(keys, [...rows, ...this.linkedRows(node.id, folded, !added && !!m, false)])
  }

  /** The lines of mirrored field groups. */
  private linkedRows(
    id: string,
    folded: Folded,
    mainHas: boolean,
    conflicts: boolean
  ): PropertyRow[] {
    const describe = this.describer(id)
    return folded.rows.map((row) =>
      makeProperty(
        {
          key: row.key,
          label: row.label,
          group: propertyGroup(row.describeKey),
          base: row.base,
          main: row.main,
          branch: row.branch,
          baseSet: row.baseSet,
          branchSet: row.branchSet,
          mainHas,
          describe: describe(row.describeKey),
          conflicts,
          mirrored: row.mirrored
        },
        this.ctx.twoWay
      )
    )
  }

  private addedPiece(r: SnapshotNode): Piece | null {
    const { branch, base } = this.ctx
    if (this.comesWithInstance(branch, base, r)) return null
    const replay: PieceReplay = { node: r, place: placeIn(branch, r) }
    if (r.type === 'INSTANCE') {
      replay.subtree = subtreeOf(branch, r).filter((node) => !base.node(node.id))
    }
    return finishPiece({
      ...this.draftOf(branch, r),
      status: 'added',
      previousName: null,
      rows: this.oneSidedRows(branch, r, true),
      conflict: 'none',
      deletedOn: null,
      replay
    })
  }

  private deletedPiece(b: SnapshotNode): Piece | null {
    const { base, branch, main, twoWay } = this.ctx
    if (this.comesWithInstance(base, branch, b)) return null
    const m = main.node(b.id)
    const mainEdited =
      !twoWay &&
      m !== undefined &&
      (m.parentId !== b.parentId || changedFields(b, m).some((key) => this.listed(base, b, key)))
    return finishPiece({
      ...this.draftOf(base, b),
      status: 'deleted',
      previousName: null,
      rows: this.oneSidedRows(base, b, false),
      conflict: mainEdited ? 'edit-delete' : 'none',
      deletedOn: mainEdited ? 'branch' : null,
      replay: {}
    })
  }

  /** Sorts a modified layer's changed fields into causes and bookkeeping, recording effects. */
  private sortFields(item: Delta, b: SnapshotNode, r: SnapshotNode): Sorted {
    const { base, branch } = this.ctx
    const sorted: Sorted = { causes: [], bookkeeping: [] }
    const topLevel = branch.isTopLevel(r) && base.isTopLevel(b)
    for (const key of item.keys) {
      if (NOISE_FIELDS.has(key) || (topLevel && POSITION_KEYS.has(key))) continue
      if (BOOKKEEPING_FIELDS.has(key)) {
        sorted.bookkeeping.push(key)
        continue
      }
      const received = this.effects.received(b, r, key)
      // A layer moved to another parent is placed anew: its position is its own.
      if (received && !(received.kind === 'layout' && item.parentChanged)) {
        this.hit(
          r.id,
          received.kind,
          received.causeId,
          received.kind === 'layout' ? r.parentId : null
        )
        continue
      }
      sorted.causes.push(key)
    }
    return sorted
  }

  private causeRows(b: SnapshotNode, r: SnapshotNode, causes: readonly string[]): PropertyRow[] {
    const m = this.ctx.main.node(r.id)
    const describe = this.describer(r.id)
    const folded = foldLinked(causes, { base: b, main: m, branch: r }, fieldLabel)
    const rows = folded.rest.map((key) => {
      const before = fieldOf(b, key)
      const after = fieldOf(r, key)
      const nudge =
        POSITION_KEYS.has(key) &&
        typeof before === 'number' &&
        typeof after === 'number' &&
        Math.abs(after - before) < NUDGE_PX
      return makeProperty(
        {
          key,
          base: before,
          main: m ? fieldOf(m, key) : undefined,
          branch: after,
          baseSet: isSetField(b, key),
          branchSet: isSetField(r, key),
          mainHas: m !== undefined,
          describe: describe(key),
          nudge,
          mirrored: folded.mirrors.get(key)
        },
        this.ctx.twoWay
      )
    })
    return inKeyOrder(causes, [...rows, ...this.linkedRows(r.id, folded, m !== undefined, true)])
  }

  /** The row for a change of place: parent (or page), else order among siblings. */
  private treeRow(item: Delta, b: SnapshotNode, r: SnapshotNode): PropertyRow | null {
    const { base, main, branch, twoWay } = this.ctx
    const m = main.node(r.id)
    const describe = this.describer(r.id)
    if (item.parentChanged) {
      const key = base.isPage(b.parentId) && branch.isPage(r.parentId) ? 'page' : 'parent'
      return makeProperty(
        {
          key,
          base: b.parentId,
          main: m ? m.parentId : undefined,
          branch: r.parentId,
          baseSet: true,
          branchSet: true,
          mainHas: m !== undefined,
          describe: describe(key)
        },
        twoWay
      )
    }
    if (!item.reordered) return null
    return makeProperty(
      {
        key: 'order',
        base: b.index,
        main: m ? m.index : undefined,
        branch: r.index,
        baseSet: true,
        branchSet: true,
        mainHas: m !== undefined,
        describe: describe('order'),
        nudge: orderIsNudge(base, branch, b, r),
        conflicts: false
      },
      twoWay
    )
  }

  /** What merging a modified layer writes: its causes, bookkeeping, and its place if it moved. */
  private replayOf(item: Delta, r: SnapshotNode, sorted: Sorted, editDelete: boolean): PieceReplay {
    const replay: PieceReplay = {}
    // Source metadata follows the edit on main (`markSourceFieldsEdited`); it is not copied over.
    const writes = [...sorted.causes, ...sorted.bookkeeping.filter((key) => key !== 'source')]
    if (item.parentChanged) {
      for (const key of item.keys)
        if (TRANSFORM_KEYS.has(key) && !writes.includes(key)) writes.push(key)
    }
    if (writes.length > 0) {
      const fields: Record<string, EncodedValue> = {}
      const absent: string[] = []
      for (const key of writes) {
        const value = fieldOf(r, key)
        if (value === undefined) absent.push(key)
        else fields[key] = value
      }
      replay.fields = fields
      if (absent.length > 0) replay.absent = absent
    }
    const treeChanged = item.parentChanged || item.pageChanged || item.reordered
    if (treeChanged || editDelete) replay.place = placeIn(this.ctx.branch, r)
    // Main deleted it: keeping the branch's side means making it again.
    if (editDelete) replay.node = r
    return replay
  }

  private modifiedPiece(item: Delta, b: SnapshotNode, r: SnapshotNode): Piece | null {
    const { base, main, branch, twoWay } = this.ctx
    const sorted = this.sortFields(item, b, r)
    const treeChanged = item.parentChanged || item.pageChanged || item.reordered
    if (sorted.causes.length === 0 && !treeChanged) {
      this.keepBookkeeping(r, sorted.bookkeeping)
      return null
    }
    const rows = this.causeRows(b, r, sorted.causes)
    const tree = this.treeRow(item, b, r)
    if (tree) rows.push(tree)
    const editDelete = !twoWay && main.node(r.id) === undefined
    return finishPiece({
      ...this.draftOf(branch, r),
      status: statusOf(sorted.causes, item),
      previousName: sorted.causes.includes('name') ? base.name(b.id) : null,
      rows,
      conflict: editDelete ? 'edit-delete' : 'none',
      deletedOn: editDelete ? 'main' : null,
      replay: this.replayOf(item, r, sorted, editDelete)
    })
  }

  private keepBookkeeping(r: SnapshotNode, keys: readonly string[]): void {
    const carried = keys.filter((key) => key !== 'source')
    if (carried.length === 0) return
    const fields: Record<string, EncodedValue> = {}
    for (const key of carried) {
      const value = fieldOf(r, key)
      if (value !== undefined) fields[key] = value
    }
    this.bookkeepingOnly.set(r.id, fields)
  }

  /** Pieces inside an instance carry its override record, so a later sync keeps them. */
  private attachBookkeeping(pieces: Piece[]): void {
    if (this.bookkeepingOnly.size === 0) return
    for (const piece of pieces) {
      if (piece.status === 'deleted') continue
      const extra: NonNullable<PieceReplay['extra']> = []
      for (const node of this.ctx.branch.lineage(piece.id)) {
        const fields = node.id === piece.id ? undefined : this.bookkeepingOnly.get(node.id)
        if (fields) extra.push({ id: node.id, fields })
      }
      if (extra.length > 0) piece.replay.extra = extra
    }
  }

  /**
   * The piece whose change reflowed the children of `parentId`: the parent itself, else a child
   * added, removed or changed, else what reflowed the parent in turn.
   */
  layoutCause(parentId: string | null, pieceIds: ReadonlySet<string>, depth = 0): string | null {
    if (!parentId || depth > 32) return null
    if (pieceIds.has(parentId)) return parentId
    const { base, branch } = this.ctx
    const children = [
      ...(branch.node(parentId)?.childIds ?? []),
      ...(base.node(parentId)?.childIds ?? [])
    ]
    const child = children.find((id) => pieceIds.has(id))
    if (child) return child
    return this.layoutCause(branch.node(parentId)?.parentId ?? null, pieceIds, depth + 1)
  }
}

/** Rows in the order of the fields they stand for. */
function inKeyOrder(keys: readonly string[], rows: PropertyRow[]): PropertyRow[] {
  const at = (row: PropertyRow) => {
    let first = keys.length
    for (const key of [row.change.key, ...(row.change.mirrored ?? [])]) {
      const index = keys.indexOf(key)
      if (index !== -1 && index < first) first = index
    }
    return first
  }
  return rows
    .map((row) => ({ row, at: at(row) }))
    .sort((a, b) => a.at - b.at)
    .map((item) => item.row)
}

function statusOf(causes: readonly string[], item: Delta): PieceStatus {
  const others = causes.filter((key) => key !== 'name')
  if (item.parentChanged || item.pageChanged) return others.length > 0 ? 'modified' : 'moved'
  if (others.length > 0) return 'modified'
  if (causes.length > 0) return item.reordered ? 'modified' : 'renamed'
  return 'moved'
}
