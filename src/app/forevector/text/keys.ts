/**
 * The Text menu's added items and their keys, as data only, so the menu schema and the native
 * menu read them without the editor: Strikethrough, Alignment and Adjust, Figma's keys, which
 * Paper shares. `>` and `<` are Shift with `.` and `,`.
 */
import type { HotkeyChord } from '@tanstack/hotkeys'

import type { SceneNode } from '@open-pencil/scene-graph'
import type { MessagesOf } from '@open-pencil/vue/i18n'

import type { AppMenuActionItem, AppMenuEntry } from '@/app/shell/menu/schema/types'

export type AdjustDirection = 1 | -1
export type TextAdjustKind = 'fontSize' | 'fontWeight' | 'lineHeight' | 'letterSpacing'
export type TextAlignChoice = SceneNode['textAlignHorizontal']
export type MenuLabelKey = keyof MessagesOf<'menu'>

export const TEXT_ADJUST_KEYS: Record<TextAdjustKind, Record<'up' | 'down', HotkeyChord>> = {
  fontSize: { up: 'Mod+Shift+.', down: 'Mod+Shift+,' },
  fontWeight: { up: 'Mod+Alt+.', down: 'Mod+Alt+,' },
  lineHeight: { up: 'Alt+Shift+.', down: 'Alt+Shift+,' },
  letterSpacing: { up: 'Alt+.', down: 'Alt+,' }
}

export const TEXT_ALIGN_KEYS: Record<TextAlignChoice, HotkeyChord> = {
  LEFT: 'Mod+Alt+L',
  CENTER: 'Mod+Alt+T',
  RIGHT: 'Mod+Alt+R',
  JUSTIFIED: 'Mod+Alt+J'
}

/** Figma's strikethrough key (Paper uses ⇧⌘S, which is Save As here). */
export const STRIKETHROUGH_KEYS: HotkeyChord = 'Mod+Shift+X'

export interface AdjustStep {
  id: string
  kind: TextAdjustKind
  direction: AdjustDirection
  label: string
  labelKey: MenuLabelKey
  testId: string
  keys: HotkeyChord
}

export interface AlignChoice {
  id: string
  align: TextAlignChoice
  label: string
  labelKey: MenuLabelKey
  keys: HotkeyChord
}

function step(
  kind: TextAdjustKind,
  direction: AdjustDirection,
  label: string,
  labelKey: MenuLabelKey
): AdjustStep {
  const way = direction > 0 ? 'up' : 'down'
  return {
    id: `text.adjust-${kind}-${way}`,
    kind,
    direction,
    label,
    labelKey,
    testId: `context-adjust-${kind}-${way}`,
    keys: TEXT_ADJUST_KEYS[kind][way]
  }
}

/** Font size, weight, line height and letter spacing, each up then down, as Figma lists them. */
export const TEXT_ADJUST_STEPS: readonly AdjustStep[] = [
  step('fontSize', 1, 'Increase font size', 'increaseFontSize'),
  step('fontSize', -1, 'Decrease font size', 'decreaseFontSize'),
  step('fontWeight', 1, 'Increase font weight', 'increaseFontWeight'),
  step('fontWeight', -1, 'Decrease font weight', 'decreaseFontWeight'),
  step('lineHeight', 1, 'Increase line height', 'increaseLineHeight'),
  step('lineHeight', -1, 'Decrease line height', 'decreaseLineHeight'),
  step('letterSpacing', 1, 'Increase letter spacing', 'increaseLetterSpacing'),
  step('letterSpacing', -1, 'Decrease letter spacing', 'decreaseLetterSpacing')
]

function choice(align: TextAlignChoice, id: string, label: string, labelKey: MenuLabelKey) {
  return { id: `text.${id}`, align, label, labelKey, keys: TEXT_ALIGN_KEYS[align] }
}

export const TEXT_ALIGN_CHOICES: readonly AlignChoice[] = [
  choice('LEFT', 'align-left', 'Align text left', 'alignTextLeft'),
  choice('CENTER', 'align-center', 'Align text center', 'alignTextCenter'),
  choice('RIGHT', 'align-right', 'Align text right', 'alignTextRight'),
  choice('JUSTIFIED', 'align-justify', 'Justify text', 'justifyText')
]

export const TEXT_STRIKETHROUGH_ITEM: AppMenuActionItem = {
  id: 'text.strikethrough',
  label: 'Strikethrough',
  shortcut: STRIKETHROUGH_KEYS
}

/** Text › Alignment and Text › Adjust, the steps of Adjust in pairs. */
export const TEXT_MENU_SUBMENUS: AppMenuEntry[] = [
  {
    id: 'text.alignment',
    label: 'Alignment',
    sub: TEXT_ALIGN_CHOICES.map((entry): AppMenuActionItem => ({
      id: entry.id,
      label: entry.label,
      shortcut: entry.keys
    }))
  },
  {
    id: 'text.adjust',
    label: 'Adjust',
    sub: TEXT_ADJUST_STEPS.flatMap((entry, index): AppMenuEntry[] => [
      ...(index > 0 && index % 2 === 0 ? [{ type: 'separator' as const }] : []),
      { id: entry.id, label: entry.label, shortcut: entry.keys }
    ])
  }
]

/** Each added Text item's label in the `menu` messages, for the menu's translated labels. */
export const TEXT_MENU_LABEL_KEYS: Record<string, MenuLabelKey> = {
  'text.strikethrough': 'strikethrough',
  'text.alignment': 'textAlignment',
  'text.adjust': 'textAdjust',
  ...Object.fromEntries(TEXT_ALIGN_CHOICES.map((entry) => [entry.id, entry.labelKey])),
  ...Object.fromEntries(TEXT_ADJUST_STEPS.map((entry) => [entry.id, entry.labelKey]))
}
