/**
 * Forevector: building a piece's property rows and churn. A property is a line: a value changed
 * is −1 +1, a value set where there was none +1, one cleared −1 (diff.md rule 1).
 */
import { encodedEqual } from '../codec'
import { fieldLabel, propertyGroup } from '../fields'
import { sentenceOf } from '../labels'
import type {
  Churn,
  ConflictKind,
  EncodedValue,
  Piece,
  PieceKind,
  PieceReplay,
  PieceStatus,
  PropertyChange,
  PropertyGroup
} from '../types'

export type SideName = 'base' | 'main' | 'branch'

export interface PropertyInput {
  key: string
  label?: string
  base: EncodedValue | undefined
  main: EncodedValue | undefined
  branch: EncodedValue | undefined
  /** The value is the piece's own on that side, not a default; a line exists. */
  baseSet: boolean
  branchSet: boolean
  /** Main still has the piece. */
  mainHas: boolean
  describe: (value: EncodedValue | undefined, side: SideName) => string | null
  nudge?: boolean
  /** Order changes merge by their neighbours, so they never conflict. */
  conflicts?: boolean
  /** The group, when the key is not a field (`padding`). */
  group?: PropertyGroup
  /** Fields that follow this one, merged with it and never listed. */
  mirrored?: readonly string[]
}

export function emptyChurn(): Churn {
  return { add: 0, del: 0 }
}

export function addChurn(total: Churn, churn: Churn): void {
  total.add += churn.add
  total.del += churn.del
}

/** One property row and the lines it adds and removes. */
export function makeProperty(
  input: PropertyInput,
  twoWay: boolean
): {
  change: PropertyChange
  churn: Churn
} {
  const label = input.label ?? fieldLabel(input.key)
  const mainChanged = !twoWay && input.mainHas && !encodedEqual(input.base, input.main)
  const conflict =
    input.conflicts !== false && mainChanged && !encodedEqual(input.main, input.branch)
  const before = input.base === undefined ? null : input.describe(input.base, 'base')
  const after = input.branch === undefined ? null : input.describe(input.branch, 'branch')
  const churn = emptyChurn()
  if (input.base === undefined) churn.add = input.branchSet ? 1 : 0
  else if (input.branch === undefined) churn.del = input.baseSet ? 1 : 0
  else if (input.baseSet || !input.branchSet) {
    churn.del = 1
    churn.add = input.branchSet || !input.baseSet ? 1 : 0
  } else churn.add = 1
  return {
    change: {
      key: input.key,
      group: input.group ?? propertyGroup(input.key),
      label,
      base: input.base,
      main: input.main,
      branch: input.branch,
      before,
      after,
      mainText: mainChanged ? input.describe(input.main, 'main') : null,
      sentence: sentenceOf(label, before, after),
      mainChanged,
      conflict,
      nudge: input.nudge === true,
      ...(input.mirrored && input.mirrored.length > 0 && { mirrored: [...input.mirrored] })
    },
    churn
  }
}

export interface PieceDraft {
  id: string
  kind: PieceKind
  status: PieceStatus
  name: string
  previousName: string | null
  nodeType: Piece['nodeType']
  path: string[]
  pageId: string | null
  frameId: string | null
  parentId: string | null
  styleId: string | null
  rows: Array<{ change: PropertyChange; churn: Churn }>
  /** Churn not shown as rows, such as an added instance's own layers. */
  extraChurn?: Churn
  conflict: ConflictKind
  deletedOn: Piece['deletedOn']
  replay: PieceReplay
}

/** A finished piece: rows ordered by group, churn summed, conflicts and nudges read off rows. */
export function finishPiece(draft: PieceDraft): Piece {
  const churn = emptyChurn()
  for (const row of draft.rows) addChurn(churn, row.churn)
  if (draft.extraChurn) addChurn(churn, draft.extraChurn)
  const properties = draft.rows.map((row) => row.change)
  const conflictKeys = properties.filter((row) => row.conflict).map((row) => row.key)
  let conflict: ConflictKind = draft.conflict
  if (conflict === 'none' && conflictKeys.length > 0) conflict = 'property'
  return {
    id: draft.id,
    kind: draft.kind,
    status: draft.status,
    name: draft.name,
    previousName: draft.previousName,
    nodeType: draft.nodeType,
    path: draft.path,
    pathText: draft.path.join(' / '),
    pageId: draft.pageId,
    frameId: draft.frameId,
    parentId: draft.parentId,
    styleId: draft.styleId,
    properties,
    churn,
    conflict,
    conflictKeys,
    deletedOn: draft.deletedOn,
    isCause: false,
    nudge:
      draft.status !== 'added' &&
      draft.status !== 'deleted' &&
      properties.length > 0 &&
      properties.every((row) => row.nudge),
    effectIds: [],
    replay: draft.replay
  }
}
