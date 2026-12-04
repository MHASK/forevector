/**
 * Forevector: the Review screen's left column, Changed screens (plans: `diff.md`, Simplified for
 * design): the screens (top-level frames) the branch changed, grouped by page, each with its
 * letter; then "Also affected", the screens changed only through a shared component, variable or
 * style, each saying what reached it. A screen whose changes are all nudges is left out.
 */
import { uniq } from 'es-toolkit'

import type { ChangeSet, FrameChange, FrameStatus } from '@/app/forevector/versions/engine/types'

/** A changed screen's letter: added, modified or deleted. */
export type ScreenStatus = 'added' | 'modified' | 'deleted'

export interface ScreenRow {
  readonly id: string
  readonly name: string
  readonly pageId: string
  readonly pageName: string
  /** Null for a screen only affected. */
  readonly status: ScreenStatus | null
  /** The key of its render now, which its Viewed mark is held against. */
  readonly viewKey: string
  /** What reached an affected screen: the shared pieces' names, as "Color/Surface". */
  readonly via: readonly string[]
}

export interface ScreenGroup {
  readonly pageId: string
  readonly pageName: string
  readonly screens: readonly ScreenRow[]
}

export interface ScreenList {
  readonly groups: readonly ScreenGroup[]
  readonly affected: readonly ScreenRow[]
  /** Every row, changed then affected, in the order they show. */
  readonly rows: readonly ScreenRow[]
}

/** The letter Aura marks a change with (`.ui-changes-status`). */
export function statusLetter(status: ScreenStatus | null): 'A' | 'M' | 'D' | null {
  if (status === 'added') return 'A'
  if (status === 'deleted') return 'D'
  return status === 'modified' ? 'M' : null
}

function screenStatus(status: FrameStatus): ScreenStatus | null {
  return status === 'affected' ? null : status
}

function rowOf(frame: FrameChange, names: ReadonlyMap<string, string>): ScreenRow {
  const affected = frame.status === 'affected'
  const via = affected ? uniq(frame.causeIds.flatMap((id) => names.get(id) ?? [])) : []
  return {
    id: frame.id,
    name: frame.name,
    pageId: frame.pageId,
    pageName: frame.pageName,
    status: screenStatus(frame.status),
    viewKey: frame.viewKey,
    via
  }
}

export function screenList(changes: Pick<ChangeSet, 'frames' | 'pieces'>): ScreenList {
  const names = new Map(changes.pieces.map((piece) => [piece.id, piece.name]))
  const groups = new Map<string, { pageId: string; pageName: string; screens: ScreenRow[] }>()
  const affected: ScreenRow[] = []
  for (const frame of changes.frames) {
    if (frame.nudgeOnly) continue
    const row = rowOf(frame, names)
    if (frame.status === 'affected') {
      affected.push(row)
      continue
    }
    const group = groups.get(frame.pageId) ?? {
      pageId: frame.pageId,
      pageName: frame.pageName,
      screens: []
    }
    group.screens.push(row)
    groups.set(frame.pageId, group)
  }
  const grouped = [...groups.values()]
  return {
    groups: grouped,
    affected,
    rows: [...grouped.flatMap((group) => group.screens), ...affected]
  }
}

/** The screen the centre opens on: the first changed one, else the first affected. */
export function firstScreen(list: ScreenList): ScreenRow | null {
  return list.rows[0] ?? null
}
