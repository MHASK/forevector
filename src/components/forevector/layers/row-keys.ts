/**
 * The next row whose text starts with `search` after `current`, wrapping round, or -1: a letter
 * typed again steps through the rows it starts, as Reka's typeahead does.
 */
export function nextRowMatch(texts: readonly string[], search: string, current: number): number {
  const repeated = /^(.)\1+$/su.exec(search)
  const wanted = (repeated?.[1] ?? search).toLowerCase()
  const skipsCurrent = wanted.length === 1
  for (let step = skipsCurrent ? 1 : 0; step < texts.length; step++) {
    const index = (Math.max(current, 0) + step) % texts.length
    if (texts[index]?.toLowerCase().startsWith(wanted)) return index
  }
  return -1
}

/** A layer row as the keyboard moves through it. */
export interface KeyedRow {
  /** Its place in the list, top to bottom. */
  index: number
  level: number
  hasChildren: boolean
  expanded: boolean
}

/** What a key pressed on a row does; `none` takes the key and does nothing. */
export type RowKeyAction =
  | { type: 'select' }
  | { type: 'toggle' }
  | { type: 'focus'; index: number }
  | { type: 'search'; text: string }
  | { type: 'none' }

type RowKey = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>

/** The row of the layer that holds the row at `index`, or -1 for a top-level row. */
export function parentRowIndex(levels: readonly number[], index: number): number {
  const level = levels[index] ?? 0
  return levels.findLastIndex((other, at) => at < index && other === level - 1)
}

/** Left and Right trade places right to left, where rows open towards the left. */
function readingKey(key: string, direction: 'ltr' | 'rtl'): string {
  if (direction === 'ltr') return key
  if (key === 'ArrowLeft') return 'ArrowRight'
  if (key === 'ArrowRight') return 'ArrowLeft'
  return key
}

/** Right opens a closed row or goes into an open one; Left closes it or goes to its holder. */
function inOrOut(key: string, row: KeyedRow, levels: readonly number[]): RowKeyAction | null {
  if (key === 'ArrowRight') {
    if (!row.hasChildren) return { type: 'none' }
    if (!row.expanded) return { type: 'toggle' }
    const child = row.index + 1
    return levels[child] === row.level + 1 ? { type: 'focus', index: child } : { type: 'none' }
  }
  if (key === 'ArrowLeft') {
    if (row.expanded) return { type: 'toggle' }
    const parent = parentRowIndex(levels, row.index)
    return parent === -1 ? { type: 'none' } : { type: 'focus', index: parent }
  }
  return null
}

/** The row Up, Down, Home, End, Page Up or Page Down moves to, stopping at the list's ends. */
function along(key: string, row: KeyedRow, levels: readonly number[]): number | null {
  const last = levels.length - 1
  if (key === 'ArrowUp') return Math.max(0, row.index - 1)
  if (key === 'ArrowDown') return Math.min(last, row.index + 1)
  if (key === 'Home' || key === 'PageUp') return 0
  if (key === 'End' || key === 'PageDown') return last
  return null
}

/**
 * The tree keys of Reka's tree items, for a list drawn in part: Enter and Space select; Right
 * opens a closed row or goes into an open one, and Left closes an open row or goes to the row
 * holding it (mirrored right to left); Up, Down, Home, End, Page Up and Page Down move along the
 * list, Shift too; a letter finds the next row it starts. Null for a key the rows leave alone.
 */
export function rowKeyAction(
  event: RowKey,
  row: KeyedRow,
  levels: readonly number[],
  direction: 'ltr' | 'rtl' = 'ltr'
): RowKeyAction | null {
  const key = readingKey(event.key, direction)
  if (key === 'Enter' || key === ' ') return { type: 'select' }
  const sideways = inOrOut(key, row, levels)
  if (sideways) return sideways
  if (event.altKey || event.ctrlKey || event.metaKey) return null
  const index = along(key, row, levels)
  if (index !== null) return { type: 'focus', index }
  return key.length === 1 ? { type: 'search', text: key } : null
}
