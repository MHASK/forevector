/**
 * Forevector: fields that mirror each other, read as the one property a designer set (diff.md
 * rule 2: count causes, not effects).
 *
 * - Corners: `cornerRadius` draws all four corners until `independentCorners` is on; setting it
 *   writes the four corner radii too. Stroke sides likewise follow `strokeWeight` until
 *   `independentStrokeWeights` is on.
 * - Padding: four sides with no shared field; set together they read as one.
 * - Strokes: each stroke repeats the layer's weight, align, cap, join and dashes.
 *
 * Each group is compared by what it draws on each side. When every side draws one value for all
 * members, the group is one line ("Corner radius 8 → 24"); when the members differ anywhere
 * (mixed radii, one corner edited alone), one line per member whose drawn value changed. The
 * other fields of the group ride along as `mirrored`: merged with the line, never listed.
 */
import { STROKE_LINE_FIELDS, STROKE_LINE_KEYS } from '@open-pencil/scene-graph/strokes'

import { encodedEqual, isEncodedObject } from '../codec'
import type { EncodedValue, PieceReplay, PropertyChange, SnapshotNode } from '../types'
import { fieldOf, isSetField } from './side'

interface LinkedGroup {
  /** The field every member follows while `mode` is off; null when the members share none. */
  uniform: string | null
  members: readonly string[]
  /** On: each member draws its own value. */
  mode: string | null
  /** The line a group drawing one value everywhere folds into. */
  foldKey: string
  foldLabel: string
  /** Two members that fold into one line when they agree everywhere (padding's axes). */
  pairs: ReadonlyArray<{ key: string; label: string; members: readonly [string, string] }>
}

const GROUPS: readonly LinkedGroup[] = [
  {
    uniform: 'cornerRadius',
    members: ['topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius'],
    mode: 'independentCorners',
    foldKey: 'cornerRadius',
    foldLabel: 'Corner radius',
    pairs: []
  },
  {
    uniform: 'strokeWeight',
    members: ['borderTopWeight', 'borderRightWeight', 'borderBottomWeight', 'borderLeftWeight'],
    mode: 'independentStrokeWeights',
    foldKey: 'strokeWeight',
    foldLabel: 'Stroke weight',
    pairs: []
  },
  {
    uniform: null,
    members: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'],
    mode: null,
    foldKey: 'padding',
    foldLabel: 'Padding',
    pairs: [
      {
        key: 'paddingHorizontal',
        label: 'Horizontal padding',
        members: ['paddingLeft', 'paddingRight']
      },
      {
        key: 'paddingVertical',
        label: 'Vertical padding',
        members: ['paddingTop', 'paddingBottom']
      }
    ]
  }
]

const LINE_FIELDS: ReadonlySet<string> = new Set(Object.values(STROKE_LINE_FIELDS))
const LINE_KEYS: ReadonlySet<string> = new Set(STROKE_LINE_KEYS)

/** A layer on each side; a side without it is undefined. */
export interface LinkedSides {
  base: SnapshotNode | undefined
  main: SnapshotNode | undefined
  branch: SnapshotNode | undefined
}

/** One line a group folds to, with its values as each side draws them. */
export interface LinkedRow {
  key: string
  label: string
  /** The field whose wording and bindings describe the values. */
  describeKey: string
  base: EncodedValue | undefined
  main: EncodedValue | undefined
  branch: EncodedValue | undefined
  baseSet: boolean
  branchSet: boolean
  mirrored: string[]
}

export interface Folded {
  rows: LinkedRow[]
  /** Keys no group took: ordinary lines. */
  rest: string[]
  /** Fields that ride along with an ordinary line, by its key (strokes with their line fields). */
  mirrors: Map<string, string[]>
}

interface Drawn {
  value: EncodedValue | undefined
  set: boolean
}

/** What `member` draws on a side: its own value in `mode`, else the group's shared value. */
function drawn(group: LinkedGroup, node: SnapshotNode | undefined, member: string): Drawn {
  if (!node) return { value: undefined, set: false }
  const shared = group.uniform && group.mode && fieldOf(node, group.mode) !== true
  const field = shared && group.uniform ? group.uniform : member
  return { value: fieldOf(node, field), set: isSetField(node, field) }
}

/** Every field of a group: its shared value, its members, its mode. */
function fieldsOf(group: LinkedGroup): string[] {
  return [group.uniform, ...group.members, group.mode].filter((key) => key !== null)
}

function present(sides: LinkedSides): SnapshotNode[] {
  return [sides.base, sides.main, sides.branch].filter((node) => node !== undefined)
}

function agree(group: LinkedGroup, sides: LinkedSides, members: readonly string[]): boolean {
  return present(sides).every((node) => {
    const first = drawn(group, node, members[0]).value
    return members.every((member) => encodedEqual(drawn(group, node, member).value, first))
  })
}

function rowOf(
  group: LinkedGroup,
  sides: LinkedSides,
  line: { key: string; label: string; member: string; describeKey: string; mirrored: string[] }
): LinkedRow {
  const base = drawn(group, sides.base, line.member)
  const branch = drawn(group, sides.branch, line.member)
  return {
    key: line.key,
    label: line.label,
    describeKey: line.describeKey,
    base: base.value,
    main: drawn(group, sides.main, line.member).value,
    branch: branch.value,
    baseSet: base.set,
    branchSet: branch.set,
    mirrored: line.mirrored
  }
}

/** Whether a line says anything: its drawn value changed, or a one-sided layer sets it. */
function shows(row: LinkedRow, sides: LinkedSides): boolean {
  if (sides.base && sides.branch) return !encodedEqual(row.base, row.branch)
  return sides.branch ? row.branchSet : row.baseSet
}

/** The lines of one group whose fields `touched` holds. */
function groupRows(
  group: LinkedGroup,
  touched: readonly string[],
  sides: LinkedSides,
  labelOf: (key: string) => string
): LinkedRow[] {
  const fields = fieldsOf(group)
  const others = (keys: readonly string[]) => touched.filter((key) => !keys.includes(key))
  const rows: LinkedRow[] = []
  if (agree(group, sides, group.members)) {
    const row = rowOf(group, sides, {
      key: group.foldKey,
      label: group.foldLabel,
      member: group.members[0],
      describeKey: group.uniform ?? group.members[0],
      mirrored: fields.filter((key) => key !== group.foldKey)
    })
    if (shows(row, sides)) rows.push(row)
  } else {
    let left = [...group.members]
    for (const pair of group.pairs) {
      if (!agree(group, sides, pair.members)) continue
      left = left.filter((member) => !pair.members.includes(member))
      const row = rowOf(group, sides, {
        key: pair.key,
        label: pair.label,
        member: pair.members[0],
        describeKey: pair.members[0],
        mirrored: [...pair.members]
      })
      if (shows(row, sides)) rows.push(row)
    }
    for (const member of left) {
      const row = rowOf(group, sides, {
        key: member,
        label: labelOf(member),
        member,
        describeKey: member,
        mirrored: []
      })
      if (shows(row, sides)) rows.push(row)
    }
  }
  // Switching a group between shared and per-member values with nothing drawn differently.
  if (rows.length === 0 && group.mode && touched.includes(group.mode)) {
    const mode = group.mode
    const base = sides.base ? fieldOf(sides.base, mode) : undefined
    const branch = sides.branch ? fieldOf(sides.branch, mode) : undefined
    rows.push({
      key: mode,
      label: labelOf(mode),
      describeKey: mode,
      base,
      main: sides.main ? fieldOf(sides.main, mode) : undefined,
      branch,
      baseSet: sides.base ? isSetField(sides.base, mode) : false,
      branchSet: sides.branch ? isSetField(sides.branch, mode) : false,
      mirrored: others([mode])
    })
  }
  return rows
}

function linesOf(value: EncodedValue | undefined): EncodedValue | undefined {
  if (!Array.isArray(value)) return value
  return value.map((stroke) => {
    if (!isEncodedObject(stroke)) return stroke
    const out: Record<string, EncodedValue> = {}
    for (const [key, item] of Object.entries(stroke)) if (!LINE_KEYS.has(key)) out[key] = item
    return out
  })
}

/** Each stroke repeats the layer's line values, or leaves them to the layer. */
function strokesRepeatLines(node: SnapshotNode): boolean {
  const strokes = fieldOf(node, 'strokes')
  if (!Array.isArray(strokes)) return false
  return strokes.every(
    (stroke) =>
      isEncodedObject(stroke) &&
      STROKE_LINE_KEYS.every(
        (key) =>
          !Object.hasOwn(stroke, key) ||
          encodedEqual(stroke[key], fieldOf(node, STROKE_LINE_FIELDS[key]))
      )
  )
}

/** Strokes that changed only in the line values their layer's own fields already show. */
function strokesMirrorLines(sides: LinkedSides, lineKeys: readonly string[]): boolean {
  const { base, branch } = sides
  if (!base || !branch || lineKeys.length === 0) return false
  if (!strokesRepeatLines(base) || !strokesRepeatLines(branch)) return false
  return encodedEqual(linesOf(fieldOf(base, 'strokes')), linesOf(fieldOf(branch, 'strokes')))
}

/**
 * Sorts `keys` (a layer's changed or set fields) into folded lines for mirrored groups and the
 * keys left for ordinary lines. `labelOf` names a field.
 */
export function foldLinked(
  keys: readonly string[],
  sides: LinkedSides,
  labelOf: (key: string) => string
): Folded {
  const rows: LinkedRow[] = []
  const taken = new Set<string>()
  for (const group of GROUPS) {
    const fields = new Set(fieldsOf(group))
    const touched = keys.filter((key) => fields.has(key))
    if (touched.length === 0) continue
    for (const key of touched) taken.add(key)
    for (const row of groupRows(group, touched, sides, labelOf)) rows.push(row)
  }
  const rest = keys.filter((key) => !taken.has(key))
  const mirrors = new Map<string, string[]>()
  const lineKeys = [...rest, ...rows.map((row) => row.key)].filter((key) => LINE_FIELDS.has(key))
  if (rest.includes('strokes') && strokesMirrorLines(sides, lineKeys)) {
    rest.splice(rest.indexOf('strokes'), 1)
    for (const row of rows) if (lineKeys.includes(row.key)) row.mirrored.push('strokes')
    for (const key of lineKeys) if (rest.includes(key)) mirrors.set(key, ['strokes'])
  }
  return { rows, rest, mirrors }
}

/** The group whose `mode` lets `key` draw its own value (a corner, a stroke side). */
function modeGroupOf(key: string): LinkedGroup | undefined {
  return GROUPS.find((group) => group.mode !== null && group.members.includes(key))
}

/**
 * Keeps main's value of per-member lines (one corner, one stroke side) inside the branch's write.
 * The branch may set the group back to one shared value, which would hide the kept member, so the
 * group is switched to per-member values and each member line writes the value it draws on its
 * side: main's for kept lines, the branch's for the rest.
 */
export function keepMembers(
  replay: PieceReplay,
  rows: readonly PropertyChange[],
  kept: readonly string[]
): PieceReplay {
  const groups = new Set(kept.map(modeGroupOf).filter((group) => group !== undefined))
  if (groups.size === 0) return replay
  const fields: Record<string, EncodedValue> = { ...replay.fields }
  const written = new Set<string>()
  for (const group of groups) {
    if (group.mode === null) continue
    fields[group.mode] = true
    written.add(group.mode)
    for (const row of rows) {
      if (!group.members.includes(row.key)) continue
      const value = kept.includes(row.key) ? row.main : row.branch
      if (value === undefined) continue
      fields[row.key] = value
      written.add(row.key)
    }
  }
  const absent = replay.absent?.filter((key) => !written.has(key))
  return { ...replay, fields, ...(absent && { absent }) }
}
