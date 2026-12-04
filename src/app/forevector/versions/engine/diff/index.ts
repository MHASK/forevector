/**
 * Forevector: the three-way piece diff (diff.md § The engine). The branch's changes against its
 * base are the pieces; main's changes since the base only show where they meet a piece, as
 * `mainChanged` values and conflicts. Layers are compared by id, and a layer whose stored fields
 * match is skipped after one pass over them, so a 60k-layer document diffs in one walk.
 */
import type { ChangeSet, DiffOptions, DocSnapshot, Piece } from '../types'
import { FrameBuilder, buildEffects, totalsOf } from './frames'
import { LayerDiff } from './layers'
import { changedVariableCauses, recordPieces } from './records'
import { Side } from './side'

const RECORD_ORDER: Record<Piece['kind'], number> = {
  page: 0,
  layer: 0,
  component: 0,
  variant: 0,
  style: 1,
  collection: 2,
  variable: 3
}

/** Where a layer sorts: its place in the branch, or near its base parent's for a deleted one. */
function sortKey(base: Side, branch: Side, piece: Piece): number {
  const own = branch.order(piece.id)
  if (own !== undefined) return own
  let offset = 0
  for (const node of base.lineage(piece.id)) {
    const at = branch.order(node.id)
    if (at !== undefined) return at + (1 - 1 / (offset + 2))
    offset++
  }
  return Number.MAX_SAFE_INTEGER
}

/**
 * The branch's change against `base`, three-way with `main`. Pass `base` as `main` for a
 * two-way diff (no conflicts).
 */
export function diffThreeWay(
  base: DocSnapshot,
  main: DocSnapshot,
  branch: DocSnapshot,
  options: DiffOptions = {}
): ChangeSet {
  const twoWay = main === base
  const baseSide = new Side(base)
  const mainSide = twoWay ? baseSide : new Side(main)
  const branchSide = new Side(branch)

  const records = recordPieces({ base: baseSide, main: mainSide, branch: branchSide, twoWay })
  const variableCauses = changedVariableCauses(baseSide, branchSide, records)
  const layerDiff = new LayerDiff({
    base: baseSide,
    main: mainSide,
    branch: branchSide,
    twoWay,
    variableCauses
  })
  const layers = layerDiff.run()

  const keys = new Map(
    layers.pieces.map((piece) => [piece.id, sortKey(baseSide, branchSide, piece)])
  )
  const pieces = [...layers.pieces, ...records].sort(
    (a, b) =>
      RECORD_ORDER[a.kind] - RECORD_ORDER[b.kind] ||
      (keys.get(a.id) ?? 0) - (keys.get(b.id) ?? 0) ||
      a.pathText.localeCompare(b.pathText)
  )
  const byId = new Map(pieces.map((piece) => [piece.id, piece]))
  const effects = buildEffects(layers.hits, byId, layerDiff)
  const frameBuilder = new FrameBuilder(baseSide, branchSide)
  for (const piece of pieces) frameBuilder.addPiece(piece)
  frameBuilder.addEffects(effects)
  const frames = frameBuilder.finish(byId, options.viewKeys !== false)
  return { twoWay, pieces, frames, effects: effects.effects, totals: totalsOf(pieces, frames) }
}
