/**
 * Forevector: what the keyboard shortcuts sheet lists (`app/forevector/shortcuts/sheet`), read
 * where each key is bound: the tool keys of the document in front, every menu item with a key
 * as the menus show it, the editor's selection keys no menu holds, and Tomadora's own keys.
 */
import { detectPlatform, type HotkeyChord } from '@tanstack/hotkeys'
import { computed } from 'vue'

import { resolveEditorProfile, type Tool } from '@open-pencil/core'
import { useEditor } from '@open-pencil/vue'
import { editorCommandMetadata, formatShortcut } from '@open-pencil/vue/editor/commands'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'
import { useMessages } from '@open-pencil/vue/i18n'

import { COPY_AS_PNG_SHORTCUT } from '@/app/editor/canvas/menu/registry'
import {
  COLLAPSE_LAYERS_KEYS,
  COPY_AS_REACT_KEYS,
  COPY_AS_TAILWIND_KEYS,
  COPY_LINK_KEYS,
  DESELECT_KEYS,
  PASTE_OVER_KEYS,
  RESIZE_TO_FIT_KEYS,
  SHOW_BRAND_PANEL_KEYS,
  SHOW_FILE_PANEL_KEYS
} from '@/app/forevector/editing/keys'
import { DEV_MODE_SHORTCUT } from '@/app/forevector/inspect/mode'
import { fvMessages } from '@/app/forevector/messages'
import { CURSOR_CHAT_KEYS } from '@/app/forevector/presence/chat/keys'
import {
  shortcutSections,
  type ShortcutGroup,
  type ShortcutRow,
  type ShortcutSource
} from '@/app/forevector/shortcuts/sheet'
import { useAppMenu } from '@/app/shell/menu/app-menu'
import { APP_MENU_SCHEMA, type AppMenuEntry } from '@/app/shell/menu/schema'
import { useToolLabels } from '@/components/toolbar/labels'

/** The selection keys only the editor binds, as Figma lists them. */
const SELECTION_COMMANDS = [
  ['selection.selectNextSibling', 'selectNextSibling'],
  ['selection.selectPreviousSibling', 'selectPreviousSibling'],
  ['selection.selectChildren', 'selectChildren'],
  ['selection.selectParent', 'selectParent']
] as const

/** Each menu item's menu, by the schema's name. */
function menusByItem(): Map<string, string> {
  const menus = new Map<string, string>()
  const walk = (menu: string, entries: readonly AppMenuEntry[]) => {
    for (const entry of entries) {
      if ('type' in entry) continue
      menus.set(entry.id, menu)
      if (entry.sub) walk(menu, entry.sub)
    }
  }
  for (const group of APP_MENU_SCHEMA) walk(group.label, group.items)
  return menus
}

/** Every item with a key in the menus as shown, with the label and key they show. */
function menuSources(entries: readonly MenuEntry[], menus: Map<string, string>): ShortcutSource[] {
  return entries.flatMap((entry): ShortcutSource[] => {
    if (entry.separator) return []
    const own =
      entry.menuId && entry.shortcut
        ? [
            {
              id: entry.menuId,
              label: entry.label,
              keys: entry.shortcut,
              menu: menus.get(entry.menuId)
            }
          ]
        : []
    return [...own, ...menuSources(entry.sub ?? [], menus)]
  })
}

export function useShortcutSheet() {
  const editor = useEditor()
  const { topMenus } = useAppMenu()
  const toolLabels = useToolLabels()
  const menu = useMessages('menu')
  const commands = useMessages('commands')
  const panels = useMessages('panels')
  const collaboration = useMessages('collaboration')
  const platform = detectPlatform()
  const menus = menusByItem()
  const key = (chord: HotkeyChord) => formatShortcut(chord, platform) ?? chord

  /** One row a tool, with the first of its keys, in the order the keys are written. */
  const tools = computed<ShortcutRow[]>(() => {
    const byTool = new Map<Tool, string>()
    for (const [code, tool] of Object.entries(resolveEditorProfile(editor.state).toolKeys))
      if (tool && !byTool.has(tool)) byTool.set(tool, code)
    return [...byTool].map(([tool, code]) => ({
      id: `tool-${tool}`,
      label: toolLabels.value[tool],
      keys: key(code as HotkeyChord)
    }))
  })

  const ownKeys = computed<ShortcutSource[]>(() => [
    ...SELECTION_COMMANDS.flatMap(([id, label]) => {
      const shortcut = editorCommandMetadata(id, platform).shortcut
      return shortcut ? [{ id, label: commands.value[label], keys: key(shortcut) }] : []
    }),
    { id: 'deselect', label: menu.value.deselect, keys: key(DESELECT_KEYS) },
    {
      id: 'paste-over-selection',
      label: menu.value.pasteOverSelection,
      keys: key(PASTE_OVER_KEYS)
    },
    { id: 'resize-to-fit', label: panels.value.resizeToFit, keys: key(RESIZE_TO_FIT_KEYS) },
    { id: 'show-file-panel', label: fvMessages.file, keys: key(SHOW_FILE_PANEL_KEYS) },
    { id: 'show-brand-panel', label: fvMessages.brand.title, keys: key(SHOW_BRAND_PANEL_KEYS) },
    { id: 'collapse-layers', label: menu.value.collapseAll, keys: key(COLLAPSE_LAYERS_KEYS) },
    { id: 'toggle-dev-mode', label: fvMessages.modes.dev, keys: key(DEV_MODE_SHORTCUT) },
    { id: 'cursor-chat', label: collaboration.value.cursorChat, keys: key(CURSOR_CHAT_KEYS) },
    // The editor's digit keys set the selection's opacity.
    { id: 'opacity', label: panels.value.opacity, keys: `${key('0')}–${key('9')}` },
    { id: 'copy-as-png', label: menu.value.copyAsPNG, keys: key(COPY_AS_PNG_SHORTCUT) },
    { id: 'copy-as-tailwind', label: menu.value.copyAsTailwind, keys: key(COPY_AS_TAILWIND_KEYS) },
    { id: 'copy-as-react', label: menu.value.copyAsReact, keys: key(COPY_AS_REACT_KEYS) },
    { id: 'copy-link', label: menu.value.copyLink, keys: key(COPY_LINK_KEYS) }
  ])

  const sections = computed(() =>
    shortcutSections(tools.value, [
      ...topMenus.value.flatMap((group) => menuSources(group.items, menus)),
      ...ownKeys.value
    ])
  )

  const groupLabels = computed<Record<ShortcutGroup, string>>(() => ({
    tools: menu.value.shortcutGroupTools,
    navigation: menu.value.shortcutGroupNavigation,
    panels: menu.value.shortcutGroupPanels,
    zoom: menu.value.shortcutGroupZoom,
    view: menu.value.view,
    selection: menu.value.shortcutGroupSelection,
    edit: menu.value.edit,
    arrange: menu.value.arrange,
    alignment: menu.value.shortcutGroupAlignment,
    layout: menu.value.shortcutGroupLayout,
    design: menu.value.shortcutGroupDesign,
    text: menu.value.text,
    export: menu.value.shortcutGroupExport,
    file: menu.value.file
  }))

  return { sections, groupLabels }
}
