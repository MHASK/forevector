/**
 * Forevector: the token list's Move up ⌘[, Move down ⌘], Move first [ and Move last ], as the
 * reference's token menu has them. The selected tokens move within their group, as a block, among
 * the rows on screen; rows a search or filter hides keep their places, as a drag leaves them.
 */
import { matchesKeyboardEvent, type HotkeyChord } from '@tanstack/hotkeys'

export type TokenMove = 'up' | 'down' | 'first' | 'last'

export const TOKEN_MOVES: readonly TokenMove[] = ['up', 'down', 'first', 'last']

export const TOKEN_MOVE_KEYS: Readonly<Record<TokenMove, HotkeyChord>> = {
  up: 'Mod+[',
  down: 'Mod+]',
  first: '[',
  last: ']'
}

/** The move a key asks for in the token list, or null. */
export function tokenMoveForKey(event: KeyboardEvent): TokenMove | null {
  return TOKEN_MOVES.find((move) => matchesKeyboardEvent(event, TOKEN_MOVE_KEYS[move])) ?? null
}

/** The rows the list shows, group by group, as ids. */
interface ShownGroup {
  rows: readonly { variable: { id: string } }[]
}

function swap(ids: string[], at: number) {
  ;[ids[at], ids[at + 1]] = [ids[at + 1], ids[at]]
}

/** One group's ids with the selected ones moved; the others keep their order. */
export function movedInGroup(
  ids: readonly string[],
  selected: ReadonlySet<string>,
  move: TokenMove
): string[] {
  const isSelected = (id: string) => selected.has(id)
  const notSelected = (id: string) => !selected.has(id)
  if (move === 'first') return [...ids.filter(isSelected), ...ids.filter(notSelected)]
  if (move === 'last') return [...ids.filter(notSelected), ...ids.filter(isSelected)]
  const next = [...ids]
  if (move === 'up') {
    for (let at = 0; at < next.length - 1; at++)
      if (notSelected(next[at]) && isSelected(next[at + 1])) swap(next, at)
  } else {
    for (let at = next.length - 2; at >= 0; at--)
      if (isSelected(next[at]) && notSelected(next[at + 1])) swap(next, at)
  }
  return next
}

function shownIds(groups: readonly ShownGroup[]): string[] {
  return groups.flatMap((group) => group.rows.map((row) => row.variable.id))
}

function movedIds(groups: readonly ShownGroup[], selected: ReadonlySet<string>, move: TokenMove) {
  return groups.flatMap((group) =>
    movedInGroup(
      group.rows.map((row) => row.variable.id),
      selected,
      move
    )
  )
}

/** Whether the move changes the list: the tokens are not already where it would put them. */
export function tokenMoveChanges(
  groups: readonly ShownGroup[],
  selectedIds: readonly string[],
  move: TokenMove
): boolean {
  const shown = shownIds(groups)
  return movedIds(groups, new Set(selectedIds), move).some((id, index) => id !== shown[index])
}

/** The collection's order after the move, or null when it changes nothing. */
export function movedTokenOrder(
  order: readonly string[],
  groups: readonly ShownGroup[],
  selectedIds: readonly string[],
  move: TokenMove
): string[] | null {
  if (!tokenMoveChanges(groups, selectedIds, move)) return null
  const moved = movedIds(groups, new Set(selectedIds), move)
  const shown = new Set(shownIds(groups))
  let next = 0
  return order.map((id) => (shown.has(id) ? (moved[next++] ?? id) : id))
}
