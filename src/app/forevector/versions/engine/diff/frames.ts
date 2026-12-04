/**
 * Forevector: a diff's effects and frames. Each layer changed as an effect counts once per frame;
 * a cause that is a piece gets its effects listed under it. Frames are those holding pieces, then
 * those reached only by effects.
 */
import { snapshotFrameKey } from '../hash'
import type { ChangeTotals, Effect, EffectKind, FrameChange, Piece } from '../types'
import type { EffectHit, LayerDiff } from './layers'
import { addChurn, emptyChurn } from './pieces'
import type { Side } from './side'

interface EffectDraft {
  causeId: string
  kind: EffectKind
  frames: Map<string, Set<string>>
  layers: Set<string>
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

function addTo(map: Map<string, Set<string>>, key: string, value: string): void {
  const set = map.get(key)
  if (set) set.add(value)
  else map.set(key, new Set([value]))
}

export interface EffectResult {
  effects: Effect[]
  /** Frame id → the layers in it changed as effects. */
  affected: Map<string, Set<string>>
}

/** Effects from the layer diff's hits, each under its cause; causes get `isCause` and ids. */
export function buildEffects(
  hits: readonly EffectHit[],
  byId: ReadonlyMap<string, Piece>,
  layerDiff: LayerDiff
): EffectResult {
  const pieceIds = new Set(byId.keys())
  const affected = new Map<string, Set<string>>()
  const drafts = new Map<string, EffectDraft>()
  for (const hit of hits) {
    if (hit.frameId) addTo(affected, hit.frameId, hit.layerId)
    const causeId =
      hit.kind === 'layout' ? layerDiff.layoutCause(hit.layoutParentId, pieceIds) : hit.causeId
    if (!causeId || causeId === hit.layerId || !pieceIds.has(causeId)) continue
    const id = `${causeId}:${hit.kind}`
    let draft = drafts.get(id)
    if (!draft) {
      draft = { causeId, kind: hit.kind, frames: new Map(), layers: new Set() }
      drafts.set(id, draft)
    }
    draft.layers.add(hit.layerId)
    if (hit.frameId) addTo(draft.frames, hit.frameId, hit.layerId)
  }
  const effects: Effect[] = []
  for (const [id, draft] of drafts) {
    const cause = byId.get(draft.causeId)
    if (!cause) continue
    const frames = [...draft.frames].map(([frameId, set]) => ({ frameId, layers: set.size }))
    const layers = plural(draft.layers.size, 'layer', 'layers')
    effects.push({
      id,
      causeId: draft.causeId,
      kind: draft.kind,
      frames,
      layers: draft.layers.size,
      sentence: `${cause.name} · affects ${layers} in ${plural(frames.length, 'frame', 'frames')}`
    })
    cause.effectIds.push(id)
    cause.isCause = true
  }
  return { effects, affected }
}

/** Builds the frame list of a diff. */
export class FrameBuilder {
  private readonly frames = new Map<string, FrameChange>()

  constructor(
    private readonly base: Side,
    private readonly branch: Side
  ) {}

  private sideOf(id: string): Side {
    return this.branch.node(id) ? this.branch : this.base
  }

  private frameOf(frameId: string): FrameChange | null {
    const existing = this.frames.get(frameId)
    if (existing) return existing
    const side = this.sideOf(frameId)
    const node = side.node(frameId)
    if (!node?.pageId) return null
    const frame: FrameChange = {
      id: frameId,
      name: side.name(frameId) ?? '',
      pageId: node.pageId,
      pageName: side.name(node.pageId) ?? '',
      status: 'affected',
      pieceIds: [],
      causeIds: [],
      affectedLayers: 0,
      churn: emptyChurn(),
      conflicts: 0,
      nudgeOnly: false,
      viewKey: ''
    }
    this.frames.set(frameId, frame)
    return frame
  }

  addPiece(piece: Piece): void {
    const frame = piece.frameId ? this.frameOf(piece.frameId) : null
    if (!frame) return
    if (piece.id === frame.id) {
      frame.pieceIds.unshift(piece.id)
      if (piece.status === 'added' || piece.status === 'deleted') frame.status = piece.status
    } else frame.pieceIds.push(piece.id)
    if (frame.status === 'affected') frame.status = 'modified'
    addChurn(frame.churn, piece.churn)
    if (piece.conflict !== 'none') frame.conflicts++
  }

  addEffects({ effects, affected }: EffectResult): void {
    for (const effect of effects) {
      for (const { frameId } of effect.frames) {
        const frame = this.frameOf(frameId)
        if (frame && !frame.causeIds.includes(effect.causeId)) frame.causeIds.push(effect.causeId)
      }
    }
    for (const [frameId, layerIds] of affected) {
      const frame = this.frameOf(frameId)
      if (frame) frame.affectedLayers = layerIds.size
    }
  }

  /** The frames in page order, then by place on the page; view keys hashed when asked. */
  finish(byId: ReadonlyMap<string, Piece>, viewKeys: boolean): FrameChange[] {
    for (const frame of this.frames.values()) {
      frame.nudgeOnly =
        frame.affectedLayers === 0 &&
        frame.pieceIds.length > 0 &&
        frame.pieceIds.every((id) => byId.get(id)?.nudge === true)
      if (viewKeys && frame.status !== 'deleted') {
        frame.viewKey = snapshotFrameKey(this.branch.snap, frame.id)
      }
    }
    const indexOf = (id: string) => this.sideOf(id).node(id)?.index ?? 0
    return [...this.frames.values()].sort(
      (a, b) =>
        this.branch.pageIndex(a.pageId) - this.branch.pageIndex(b.pageId) ||
        indexOf(a.id) - indexOf(b.id)
    )
  }
}

export function totalsOf(pieces: readonly Piece[], frames: readonly FrameChange[]): ChangeTotals {
  const churn = emptyChurn()
  for (const piece of pieces) addChurn(churn, piece.churn)
  return {
    churn,
    pieces: pieces.length,
    frames: frames.filter((frame) => frame.status !== 'affected').length,
    affectedFrames: frames.filter((frame) => frame.status === 'affected').length,
    conflicts: pieces.filter((piece) => piece.conflict !== 'none').length,
    nudges: pieces.filter((piece) => piece.nudge).length
  }
}
