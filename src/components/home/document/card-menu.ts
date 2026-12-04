import type { Component } from 'vue'

import type { Color } from '@open-pencil/scene-graph/primitives'
import type { MessagesOf } from '@open-pencil/vue/i18n'

import { PEER_COLORS } from '@/constants'

/**
 * Forevector: a file card's menu as the reference's (paper-capture/panel-spec.md § 20): Open, Open
 * in new tab, Copy link | Rename, Duplicate, Move to… | Archive, in its groups and order. Tomadora's
 * own items go into those groups: starring into the first, a list's other items after Move to…,
 * and Delete or Remove from recent after Archive. An item a list cannot carry out for a file stays,
 * greyed, as the reference greys Move to… with one team; one that cannot be where the app runs,
 * such as Open in new tab in the browser, which has no tabs, is left out.
 */

/**
 * The reference's items a list may carry out; each but Rename emits `select` with its id, and
 * Rename edits the name in place, then emits `rename`.
 */
export type CardMenuAction =
  | 'open-in-new-tab'
  | 'copy-link'
  | 'rename'
  | 'duplicate'
  | 'move'
  | 'archive'

export interface CardMenu {
  /** The list row's ⋯ button's name. */
  actions: string
  /**
   * The last item: Delete, or what takes the file off a list, such as Remove from recent; none
   * without it.
   */
  delete?: string
  /** `false` marks a last item that only takes the file off a list. */
  destructive?: boolean
  /** The reference's items this list carries out; the others are greyed. */
  can?: readonly CardMenuAction[]
  /** The reference's items left out, as Open in new tab where there are no tabs. */
  hidden?: readonly CardMenuAction[]
  /** Whether the file is archived, so Archive reads Unarchive. */
  archived?: boolean
  /** More items, after Move to…; an item with the id `move` is Move to… itself. */
  items?: { id: string; label: string; icon?: Component }[]
}

export interface CardMenuItem {
  id: string
  label: string
  disabled: boolean
}

type FileMessages = MessagesOf<'files'>

/** The menu's groups, in order, for `starred` (left out, no star item). */
export function cardMenuGroups(
  menu: CardMenu,
  starred: boolean | undefined,
  labels: Pick<
    FileMessages,
    | 'cardOpen'
    | 'cardOpenInNewTab'
    | 'cardCopyLink'
    | 'cardRename'
    | 'cardDuplicate'
    | 'cardMoveTo'
    | 'cardArchive'
    | 'cardUnarchive'
    | 'addToStarred'
    | 'removeFromStarred'
  >
): CardMenuItem[][] {
  const extra = menu.items ?? []
  const can = new Set<string>([...(menu.can ?? []), ...extra.map((item) => item.id)])
  const hidden = new Set<string>(menu.hidden)
  const item = (id: CardMenuAction, label: string): CardMenuItem[] =>
    hidden.has(id) ? [] : [{ id, label, disabled: !can.has(id) }]
  const first: CardMenuItem[] = [
    { id: 'open', label: labels.cardOpen, disabled: false },
    ...item('open-in-new-tab', labels.cardOpenInNewTab),
    ...item('copy-link', labels.cardCopyLink)
  ]
  if (starred !== undefined) {
    first.push({
      id: 'star',
      label: starred ? labels.removeFromStarred : labels.addToStarred,
      disabled: false
    })
  }
  const last = [
    ...item('archive', menu.archived ? labels.cardUnarchive : labels.cardArchive),
    ...(menu.delete ? [{ id: 'delete', label: menu.delete, disabled: false }] : [])
  ]
  return [
    first,
    [
      ...item('rename', labels.cardRename),
      ...item('duplicate', labels.cardDuplicate),
      ...item('move', labels.cardMoveTo),
      ...extra
        .filter((entry) => entry.id !== 'move')
        .map((entry) => ({ id: entry.id, label: entry.label, disabled: false }))
    ],
    last
  ].filter((group) => group.length > 0)
}

/** A person's colour that stays the same for their id, as an account's avatar takes it. */
export function ownerColor(id: string): Color {
  let hash = 0
  for (const character of id) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0
  return PEER_COLORS[hash % PEER_COLORS.length] ?? PEER_COLORS[0]
}
