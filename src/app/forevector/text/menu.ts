import { formatShortcut } from '@open-pencil/vue/editor/commands'
import type { EditorShortcut } from '@open-pencil/vue/editor/keyboard'
/**
 * What Text › Strikethrough, Alignment and Adjust run (items and keys in `./keys`): the menu's
 * actions, the editor's keys, and the canvas menu's Adjust text submenu, which lists the same
 * steps. Each waits, as the other Text items do, while a field has focus.
 */
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

import type { EditorStore } from '@/app/editor/active-store'

import {
  adjustSelectedText,
  alignSelectedText,
  hasSelectedText,
  toggleSelectedTextStrikethrough
} from './adjust'
import {
  STRIKETHROUGH_KEYS,
  TEXT_ADJUST_STEPS,
  TEXT_ALIGN_CHOICES,
  TEXT_STRIKETHROUGH_ITEM,
  type AdjustDirection,
  type AdjustStep,
  type MenuLabelKey,
  type TextAdjustKind
} from './keys'

/** The actions of the added Text items, on the selection of the store given when they run. */
export function createTextMenuActions(
  store: () => EditorStore,
  guard: (action: () => void) => () => void = (action) => action
): Record<string, () => void> {
  return {
    'text.strikethrough': guard(() => toggleSelectedTextStrikethrough(store())),
    ...Object.fromEntries(
      TEXT_ALIGN_CHOICES.map((entry) => [
        entry.id,
        guard(() => alignSelectedText(store(), entry.align))
      ])
    ),
    ...Object.fromEntries(
      TEXT_ADJUST_STEPS.map((entry) => [
        entry.id,
        guard(() => void adjustSelectedText(store(), entry.kind, entry.direction))
      ])
    )
  }
}

const TEXT_ITEM_IDS = new Set([
  TEXT_STRIKETHROUGH_ITEM.id,
  ...TEXT_ALIGN_CHOICES.map((entry) => entry.id),
  ...TEXT_ADJUST_STEPS.map((entry) => entry.id)
])

/** Whether an added Text item is greyed: each waits for a selected text layer. Undefined for others. */
export function textMenuItemDisabled(store: EditorStore, id: string): boolean | undefined {
  return TEXT_ITEM_IDS.has(id) ? !hasSelectedText(store) : undefined
}

/** The keys of the added Text items. */
export function textShortcuts(store: EditorStore): EditorShortcut[] {
  return [
    {
      id: 'text-strikethrough',
      keys: STRIKETHROUGH_KEYS,
      run: () => toggleSelectedTextStrikethrough(store)
    },
    ...TEXT_ALIGN_CHOICES.map((entry) => ({
      id: entry.id.replace('.', '-'),
      keys: entry.keys,
      run: () => alignSelectedText(store, entry.align)
    })),
    ...TEXT_ADJUST_STEPS.map((entry) => ({
      id: entry.id.replace('.', '-'),
      keys: entry.keys,
      run: () => void adjustSelectedText(store, entry.kind, entry.direction)
    }))
  ]
}

/** The canvas menu's Adjust text submenu: the same steps, in pairs. */
export function textAdjustMenuEntries(
  labels: Pick<Record<MenuLabelKey, string>, AdjustStep['labelKey']>,
  run: (kind: TextAdjustKind, direction: AdjustDirection) => void
): MenuEntry[] {
  return TEXT_ADJUST_STEPS.flatMap((entry, index): MenuEntry[] => [
    ...(index > 0 && index % 2 === 0 ? [{ separator: true } as const] : []),
    {
      label: labels[entry.labelKey],
      shortcut: formatShortcut(entry.keys),
      testId: entry.testId,
      action: () => run(entry.kind, entry.direction)
    }
  ])
}
