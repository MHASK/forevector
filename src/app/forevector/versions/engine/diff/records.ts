/**
 * Forevector: variables and collections as pieces. A variable's lines are its name, type,
 * collection, its value in each mode and its token fields; a collection's are its name, each mode
 * and its default mode.
 */
import { uniq } from 'es-toolkit'

import type { Variable, VariableCollection } from '@open-pencil/scene-graph'
import { variableValueReferences } from '@open-pencil/scene-graph/variables'

import { encodeValue, encodedEqual, entryOf } from '../codec'
import { describeVariableValue } from '../labels'
import type { EncodedValue, Piece, PieceReplay, PieceStatus } from '../types'
import { finishPiece, makeProperty, type SideName } from './pieces'
import type { Side } from './side'

type Lines = Map<string, EncodedValue>

const VARIABLE_TOKEN_FIELDS = [
  'description',
  'scopes',
  'codeSyntax',
  'hiddenFromPublishing',
  'unit',
  'expressions'
] as const satisfies readonly (keyof Variable)[]

function isLive(variable: Variable | undefined): variable is Variable {
  return variable !== undefined && variable.deleted !== true
}

function variableLines(variable: Variable): Lines {
  const lines: Lines = new Map()
  lines.set('name', variable.name)
  lines.set('type', variable.type)
  lines.set('collection', variable.collectionId)
  for (const [modeId, value] of Object.entries(variable.valuesByMode)) {
    lines.set(`value:${modeId}`, encodeValue(value))
  }
  for (const key of VARIABLE_TOKEN_FIELDS) {
    const value = variable[key]
    if (value === undefined || value === '' || value === false) continue
    lines.set(key, encodeValue(value))
  }
  return lines
}

function collectionLines(collection: VariableCollection): Lines {
  const lines: Lines = new Map()
  lines.set('name', collection.name)
  for (const mode of collection.modes) lines.set(`mode:${mode.modeId}`, mode.name)
  lines.set('defaultModeId', collection.defaultModeId)
  return lines
}

interface RecordSides<T> {
  base: T | undefined
  main: T | undefined
  branch: T | undefined
}

function statusOf(baseLines: Lines | null, branchLines: Lines | null, keys: string[]): PieceStatus {
  if (!baseLines) return 'added'
  if (!branchLines) return 'deleted'
  if (keys.length === 1 && keys[0] === 'name') return 'renamed'
  if (keys.length === 1 && keys[0] === 'collection') return 'moved'
  return 'modified'
}

function changedLines(a: Lines, b: Lines): string[] {
  return uniq([...a.keys(), ...b.keys()]).filter((key) => !encodedEqual(a.get(key), b.get(key)))
}

interface RecordContext {
  base: Side
  main: Side
  branch: Side
  twoWay: boolean
}

function describeRecordValue(ctx: RecordContext, key: string) {
  return (value: EncodedValue | undefined, sideName: SideName): string | null => {
    if (value === undefined) return null
    const side = ctx[sideName]
    if (key.startsWith('value:')) return describeVariableValue(value, side.names)
    if (key === 'collection' && typeof value === 'string') {
      return entryOf(side.snap.collections, value)?.name ?? 'A collection'
    }
    if (key === 'defaultModeId' && typeof value === 'string') {
      return side.names.mode(value) ?? 'A mode'
    }
    if (typeof value === 'string') return value
    if (typeof value === 'boolean') return value ? 'On' : 'Off'
    if (typeof value === 'number') return String(value)
    return 'Set'
  }
}

function recordLabel(ctx: RecordContext, key: string): string | undefined {
  if (key.startsWith('value:')) {
    const modeId = key.slice('value:'.length)
    const mode = ctx.branch.names.mode(modeId) ?? ctx.base.names.mode(modeId)
    return mode ? `Value · ${mode}` : 'Value'
  }
  if (key.startsWith('mode:')) return 'Mode'
  if (key === 'collection') return 'Collection'
  return undefined
}

interface LinesBySide {
  base: Lines | null
  main: Lines | null
  branch: Lines | null
}

/** A record main edited that the branch deleted, or main deleted that the branch edited. */
function recordDeletedOn(
  ctx: RecordContext,
  status: PieceStatus,
  lines: LinesBySide
): Piece['deletedOn'] {
  if (ctx.twoWay) return null
  if (status === 'deleted') {
    const mainEdited = lines.main && lines.base && changedLines(lines.base, lines.main).length > 0
    return mainEdited ? 'branch' : null
  }
  return status !== 'added' && !lines.main ? 'main' : null
}

function recordPiece<T extends Variable | VariableCollection>(
  ctx: RecordContext,
  kind: 'variable' | 'collection',
  id: string,
  sides: RecordSides<T>,
  linesOf: (record: T) => Lines,
  pathOf: (record: T, side: Side) => string[],
  replayOf: (record: T | null) => PieceReplay
): Piece | null {
  const lines: LinesBySide = {
    base: sides.base ? linesOf(sides.base) : null,
    main: sides.main ? linesOf(sides.main) : null,
    branch: sides.branch ? linesOf(sides.branch) : null
  }
  const record = sides.branch ?? sides.base
  if (!record) return null
  const keys = changedLines(lines.base ?? new Map(), lines.branch ?? new Map())
  if (keys.length === 0) return null
  const status = statusOf(lines.base, lines.branch, keys)
  const rows = keys.map((key) =>
    makeProperty(
      {
        key,
        label: recordLabel(ctx, key),
        base: lines.base?.get(key),
        main: lines.main?.get(key),
        branch: lines.branch?.get(key),
        baseSet: lines.base?.has(key) ?? false,
        branchSet: lines.branch?.has(key) ?? false,
        mainHas: lines.main !== null,
        describe: describeRecordValue(ctx, key)
      },
      ctx.twoWay
    )
  )
  const deletedOn = recordDeletedOn(ctx, status, lines)
  return finishPiece({
    id,
    kind,
    status,
    name: record.name,
    previousName: status === 'renamed' && sides.base ? sides.base.name : null,
    nodeType: null,
    path: pathOf(record, sides.branch ? ctx.branch : ctx.base),
    pageId: null,
    frameId: null,
    parentId: null,
    styleId: null,
    rows,
    conflict: deletedOn ? 'edit-delete' : 'none',
    deletedOn,
    replay: replayOf(sides.branch ?? null)
  })
}

/** Variable pieces and collection pieces, collections first. */
export function recordPieces(ctx: RecordContext): Piece[] {
  const pieces: Piece[] = []
  const { base, main, branch } = ctx
  const collectionIds = uniq([
    ...Object.keys(base.snap.collections),
    ...Object.keys(branch.snap.collections)
  ])
  for (const id of collectionIds) {
    const piece = recordPiece(
      ctx,
      'collection',
      id,
      {
        base: entryOf(base.snap.collections, id),
        main: entryOf(main.snap.collections, id),
        branch: entryOf(branch.snap.collections, id)
      },
      collectionLines,
      (record) => ['Variables', record.name],
      (collection) => ({ collection })
    )
    if (piece) pieces.push(piece)
  }
  const variableIds = uniq([
    ...Object.keys(base.snap.variables),
    ...Object.keys(branch.snap.variables)
  ])
  for (const id of variableIds) {
    const live = (variable: Variable | undefined) => (isLive(variable) ? variable : undefined)
    const piece = recordPiece(
      ctx,
      'variable',
      id,
      {
        base: live(entryOf(base.snap.variables, id)),
        main: live(entryOf(main.snap.variables, id)),
        branch: live(entryOf(branch.snap.variables, id))
      },
      variableLines,
      (record, side) => [
        'Variables',
        entryOf(side.snap.collections, record.collectionId)?.name ?? 'Variables',
        ...record.name.split('/')
      ],
      (variable) => ({ variable })
    )
    if (piece) pieces.push(piece)
  }
  return pieces
}

/** Each variable whose value changed, with the piece that changed it: itself or its collection. */
function variableSeeds(branch: Side, pieces: readonly Piece[]): Map<string, string> {
  const seeds = new Map<string, string>()
  for (const piece of pieces) {
    if (piece.kind !== 'variable') continue
    const revalued = piece.properties.some(
      (row) => row.key.startsWith('value:') || row.key === 'type'
    )
    if (piece.status === 'deleted' || revalued) seeds.set(piece.id, piece.id)
  }
  // A collection whose modes changed changes what its variables resolve to.
  for (const piece of pieces) {
    if (piece.kind !== 'collection' || piece.status === 'added') continue
    const remoded = piece.properties.some(
      (row) => row.key.startsWith('mode:') || row.key === 'defaultModeId'
    )
    if (!remoded) continue
    for (const variable of Object.values(branch.snap.variables)) {
      if (variable.collectionId === piece.id && !seeds.has(variable.id)) {
        seeds.set(variable.id, piece.id)
      }
    }
  }
  return seeds
}

/** Variable id → the variables whose values alias it, on either side. */
function aliasedBy(base: Side, branch: Side): Map<string, string[]> {
  const map = new Map<string, string[]>()
  const all = [...Object.values(branch.snap.variables), ...Object.values(base.snap.variables)]
  for (const variable of all) {
    for (const value of Object.values(variable.valuesByMode)) {
      for (const target of variableValueReferences(value)) {
        const list = map.get(target)
        if (list) list.push(variable.id)
        else map.set(target, [variable.id])
      }
    }
  }
  return map
}

/**
 * The variables whose resolved value the branch changed, each with the changed variables it
 * resolves through: a variable aliasing a changed one changes with it.
 */
export function changedVariableCauses(
  base: Side,
  branch: Side,
  pieces: readonly Piece[]
): Map<string, Set<string>> {
  const aliases = aliasedBy(base, branch)
  const causes = new Map<string, Set<string>>()
  for (const [seed, cause] of variableSeeds(branch, pieces)) {
    const stack = [seed]
    const seen = new Set<string>()
    for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
      if (seen.has(id)) continue
      seen.add(id)
      const set = causes.get(id)
      if (set) set.add(cause)
      else causes.set(id, new Set([cause]))
      for (const next of aliases.get(id) ?? []) stack.push(next)
    }
  }
  return causes
}
