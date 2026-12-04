import { computed, type Ref } from 'vue'

import type { Editor } from '@open-pencil/core'
import { formatShortcut, type useEditorCommands } from '@open-pencil/vue/editor/commands'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

import type { CanvasContextTarget } from '@/app/editor/canvas/context-selection'
import type { createCanvasMenuActions } from '@/app/editor/canvas/menu/actions'
import {
  CANVAS_COPY_AS_GROUPS,
  CANVAS_COPY_AS_GROUP_TEST_ID,
  CANVAS_COPY_LINK_ACTION,
  CANVAS_PROPERTIES_ACTIONS,
  CANVAS_GENERATE_IMAGE_TEST_ID,
  CANVAS_REMOVE_BACKGROUND_TEST_ID,
  CANVAS_VECTORIZE_TEST_ID,
  type CanvasContextActionId,
  type CanvasContextActionMeta,
  type CanvasContextLabelKey
} from '@/app/editor/canvas/menu/registry'
import {
  emptyCanvasMenu,
  withCollapseAll,
  withLayerAdditions
} from '@/app/forevector/editing/canvas-menu'
import { COLLAPSE_LAYERS_KEYS, PASTE_OVER_KEYS } from '@/app/forevector/editing/keys'
import { selectLayerEntry } from '@/app/forevector/editing/select-layer'
import { copySelectionCode } from '@/app/forevector/export/copy-as'
import { selectionCSS } from '@/app/forevector/inspect/css'
import { CURSOR_CHAT_KEYS } from '@/app/forevector/presence/chat/keys'
import type { AdjustStep, MenuLabelKey } from '@/app/forevector/text/keys'
import { textAdjustMenuEntries } from '@/app/forevector/text/menu'
import { appMenuShortcutLabel } from '@/app/shell/menu/shortcut'

type CanvasMenuActions = ReturnType<typeof createCanvasMenuActions>
type CommandMenuItem = ReturnType<typeof useEditorCommands>['menuItem']

export type CanvasMenuLabels = {
  copy: string
  cut: string
  pasteHere: string
  pasteToReplace: string
  pasteAsLayers: string
  removeGuide: string
  toggleUI: string
  hideComments: string
  copyPasteAs: string
  copyAsText: string
  copyAsSVG: string
  copyAsPNG: string
  copyAsJSX: string
  copyAsCSS: string
  copyNodeId: string
  copyXPath: string
  copyProperties: string
  pasteProperties: string
  convertToVector: string
  // Forevector: Select layer and Copy link.
  selectLayer: string
  copyLink: string
  // Forevector: Copy as, and the Code panel's formats under it.
  copyAs: string
  copyAsTailwind: string
  copyAsReact: string
  copyAsVue: string
  copyAsHTML: string
  // Forevector: Remove background and Generate image (forevector/images).
  removeBackground: string
  generateImage: string
  // Forevector: Paste over selection, Rename, Adjust text and its steps, Collapse all, and cursor
  // chat (forevector/editing/canvas-menu).
  pasteOverSelection: string
  rename: string
  adjustText: string
  collapseAll: string
  cursorChat: string
} & Pick<Record<MenuLabelKey, string>, AdjustStep['labelKey']>

/** What decides which canvas menu a right-click opens. */
export type CanvasMenuState = {
  /** What a right-click on the canvas landed on; the layers panel's menu has none. */
  target?: CanvasContextTarget
  commenting: boolean
  guideSelected: boolean
  hasSelection: boolean
  canVectorizeImage: boolean
  // Forevector: whether Remove background and Generate image are offered (forevector/images).
  canRemoveBackground?: boolean
  canGenerateImage?: boolean
  // Forevector: whether Adjust text and Cursor chat are offered (forevector/editing/canvas-menu).
  canAdjustText?: boolean
  canCursorChat?: boolean
}

export type CanvasMenuSources = {
  editor: Editor
  actions: CanvasMenuActions
  commandMenuItem: CommandMenuItem
  /** The layer commands, from the menu model shared with the layers panel. */
  layerEntries: readonly MenuEntry[]
  labels: CanvasMenuLabels
}

/** Forevector: what a copy entry needs, which the Export section's copy button has too. */
export type CopyMenuSources = Pick<CanvasMenuSources, 'editor' | 'actions'> & {
  labels: Pick<CanvasMenuLabels, CanvasContextLabelKey>
}

const separator: MenuEntry = { separator: true }

function runAsync(action: () => Promise<void>) {
  return () => {
    void action()
  }
}

function copyAction(
  id: CanvasContextActionId,
  editor: Editor,
  actions: CanvasMenuActions
): () => void {
  switch (id) {
    case 'copy-as-text':
      return runAsync(() =>
        actions.clipboardWrite(editor.copySelectionAsText(actions.ids()), 'text')
      )
    case 'copy-as-svg':
      return runAsync(async () =>
        actions.clipboardWrite(await editor.copySelectionAsSVG(actions.ids()), 'SVG')
      )
    case 'copy-as-png':
      return runAsync(actions.copyAsPNG)
    case 'copy-link':
      return runAsync(actions.copyLink)
    case 'copy-as-jsx':
      return runAsync(() => actions.clipboardWrite(editor.copySelectionAsJSX(actions.ids()), 'JSX'))
    // Forevector: the selection's CSS, as Dev Mode's Inspect shows it.
    case 'copy-as-css':
      return runAsync(() => actions.clipboardWrite(selectionCSS(editor, actions.ids()), 'CSS'))
    // Forevector: the Code panel's code for the selection.
    case 'copy-as-tailwind':
      return runAsync(() => copySelectionCode(editor.graph, actions.ids(), 'tailwind'))
    case 'copy-as-react':
      return runAsync(() => copySelectionCode(editor.graph, actions.ids(), 'react'))
    case 'copy-as-vue':
      return runAsync(() => copySelectionCode(editor.graph, actions.ids(), 'vue'))
    case 'copy-as-html':
      return runAsync(() => copySelectionCode(editor.graph, actions.ids(), 'html'))
    case 'copy-node-id':
      return runAsync(actions.copyNodeId)
    case 'copy-xpath':
      return runAsync(actions.copyXPath)
    case 'copy-properties':
      return runAsync(actions.copyProperties)
    case 'paste-properties':
      return runAsync(actions.pasteProperties)
    default: {
      const exhaustive: never = id
      return exhaustive
    }
  }
}

function copyEntry(
  meta: CanvasContextActionMeta,
  { editor, actions, labels }: CopyMenuSources
): MenuEntry {
  return {
    label: labels[meta.labelKey],
    testId: meta.testId,
    shortcut: formatShortcut(meta.shortcut),
    action: copyAction(meta.id, editor, actions)
  }
}

/**
 * Forevector: the Copy as entries, group by group: the picture, the code, the ids. The Export
 * section's copy button lists the first `groups` of them.
 */
export function copyAsEntries(
  sources: CopyMenuSources,
  groups: number = CANVAS_COPY_AS_GROUPS.length
): MenuEntry[] {
  return CANVAS_COPY_AS_GROUPS.slice(0, groups).flatMap((group, index) => [
    ...(index > 0 ? [separator] : []),
    ...group.map((meta) => copyEntry(meta, sources))
  ])
}

// Forevector: Copy as sits by Copy, as in Figma; Copy and Paste properties have their own group.
function copyAsEntry(sources: CanvasMenuSources): MenuEntry {
  return {
    label: sources.labels.copyAs,
    testId: CANVAS_COPY_AS_GROUP_TEST_ID,
    sub: copyAsEntries(sources)
  }
}

/**
 * The clipboard, which the layer commands follow without a separator. Forevector: as in Figma,
 * a selection adds Copy link and Copy as after Copy and Cut, and Copy and Paste properties after
 * the pastes, each group parted by a line.
 */
function clipboardEntries(state: CanvasMenuState, sources: CanvasMenuSources): MenuEntry[] {
  const { actions, labels } = sources
  const noSelection = !state.hasSelection
  const copies: MenuEntry[] = [
    {
      label: labels.copy,
      shortcut: appMenuShortcutLabel('copy'),
      testId: 'context-copy',
      disabled: noSelection,
      action: () => actions.execCommand('copy')
    },
    {
      label: labels.cut,
      shortcut: appMenuShortcutLabel('cut'),
      testId: 'context-cut',
      disabled: noSelection,
      action: () => actions.execCommand('cut')
    },
    ...(noSelection ? [] : [copyEntry(CANVAS_COPY_LINK_ACTION, sources), copyAsEntry(sources)])
  ]
  // Forevector: Paste over selection after Paste here, and Paste to replace with its key.
  const pastes: MenuEntry[] = [
    pasteHereEntry(sources),
    {
      label: labels.pasteOverSelection,
      shortcut: formatShortcut(PASTE_OVER_KEYS),
      testId: 'context-paste-over-selection',
      disabled: noSelection,
      action: runAsync(actions.pasteOver)
    },
    {
      label: labels.pasteToReplace,
      shortcut: appMenuShortcutLabel('paste-to-replace'),
      testId: 'context-paste-to-replace',
      disabled: noSelection,
      action: runAsync(actions.pasteToReplace)
    },
    pasteAsLayersEntry(sources)
  ]
  const properties = noSelection
    ? []
    : [separator, ...CANVAS_PROPERTIES_ACTIONS.map((meta) => copyEntry(meta, sources)), separator]
  return [...copies, separator, ...pastes, ...properties]
}

function pasteHereEntry({ actions, labels }: CanvasMenuSources): MenuEntry {
  return {
    label: labels.pasteHere,
    shortcut: appMenuShortcutLabel('paste'),
    testId: 'context-paste',
    action: () => actions.execCommand('paste')
  }
}

function pasteAsLayersEntry({ actions, labels }: CanvasMenuSources): MenuEntry {
  return {
    label: labels.pasteAsLayers,
    testId: 'context-paste-as-layers',
    action: actions.pasteAsLayers
  }
}

/** How the canvas looks: the UI and the comment pins. */
function viewEntries({ actions, labels }: CanvasMenuSources): MenuEntry[] {
  return [
    {
      label: labels.toggleUI,
      shortcut: appMenuShortcutLabel('toggle-ui'),
      testId: 'context-toggle-ui',
      action: actions.toggleUI
    },
    {
      label: labels.hideComments,
      shortcut: appMenuShortcutLabel('view-comments'),
      testId: 'context-hide-comments',
      action: actions.toggleCommentsOnCanvas
    }
  ]
}

/**
 * The Comment tool's short menu, as in Figma: on a layer, whether it shows and is locked; then
 * how the canvas looks.
 */
function commentEntries(onLayer: boolean, sources: CanvasMenuSources): MenuEntry[] {
  const { commandMenuItem } = sources
  const layer = onLayer
    ? [
        commandMenuItem('selection.toggleVisibility'),
        commandMenuItem('selection.toggleLock'),
        separator
      ]
    : []
  return [...layer, ...viewEntries(sources)]
}

/**
 * Forevector: the short menu over empty canvas, as the reference's: the pastes, the next and
 * previous frame, cursor chat in a room, then how the canvas looks.
 */
function emptyCanvasEntries(state: CanvasMenuState, sources: CanvasMenuSources): MenuEntry[] {
  const { actions, commandMenuItem, labels } = sources
  const chat: MenuEntry[] = state.canCursorChat
    ? [
        {
          label: labels.cursorChat,
          shortcut: formatShortcut(CURSOR_CHAT_KEYS),
          testId: 'context-cursor-chat',
          action: actions.openCursorChat
        }
      ]
    : []
  return emptyCanvasMenu([
    [pasteHereEntry(sources), pasteAsLayersEntry(sources)],
    [commandMenuItem('view.zoomNextFrame'), commandMenuItem('view.zoomPreviousFrame')],
    [...chat, ...viewEntries(sources)]
  ])
}

/** Forevector: Rename and, for a text layer, Adjust text among the layer commands. */
function layerEntries(state: CanvasMenuState, sources: CanvasMenuSources): MenuEntry[] {
  const { actions, labels } = sources
  return withLayerAdditions(sources.layerEntries, {
    rename: {
      label: labels.rename,
      shortcut: appMenuShortcutLabel('selection.rename'),
      testId: 'context-rename',
      disabled: !state.hasSelection,
      action: actions.rename
    },
    adjustText: state.canAdjustText
      ? {
          label: labels.adjustText,
          testId: 'context-adjust-text',
          sub: textAdjustMenuEntries(labels, actions.adjustText)
        }
      : null
  })
}

/** Every entry of the menu a right-click on the canvas or a layer row opens. */
export function buildCanvasMenu(state: CanvasMenuState, sources: CanvasMenuSources): MenuEntry[] {
  const { target, commenting } = state
  if (commenting && target && target !== 'guide') return commentEntries(target === 'layer', sources)
  if (state.guideSelected) {
    return [
      {
        label: sources.labels.removeGuide,
        testId: 'context-remove-guide',
        action: sources.actions.removeSelectedGuide
      }
    ]
  }
  // Forevector: over empty canvas, the reference's short menu.
  if (target === 'canvas' && !state.hasSelection && !commenting) {
    return emptyCanvasEntries(state, sources)
  }
  const entries: MenuEntry[] = [
    ...clipboardEntries(state, sources),
    ...layerEntries(state, sources)
  ]
  // Forevector: a right-click on the canvas lists the layers under it first, as Figma does.
  const selectLayer =
    target && target !== 'guide'
      ? selectLayerEntry(sources.editor, sources.labels.selectLayer)
      : null
  if (selectLayer) entries.unshift(selectLayer, separator)
  // Forevector: the image actions share one group: Convert to vector, Remove background, and
  // Generate image.
  const images: MenuEntry[] = []
  if (state.hasSelection && state.canVectorizeImage) {
    images.push({
      label: sources.labels.convertToVector,
      testId: CANVAS_VECTORIZE_TEST_ID,
      action: runAsync(sources.actions.vectorizeImage)
    })
  }
  if (state.hasSelection && state.canRemoveBackground) {
    images.push({
      label: sources.labels.removeBackground,
      testId: CANVAS_REMOVE_BACKGROUND_TEST_ID,
      action: runAsync(sources.actions.removeBackground)
    })
  }
  if (state.canGenerateImage) {
    images.push({
      label: sources.labels.generateImage,
      testId: CANVAS_GENERATE_IMAGE_TEST_ID,
      action: sources.actions.generateImage
    })
  }
  const all = images.length > 0 ? [...entries, separator, ...images] : entries
  // Forevector: the Layers panel's menu ends with Collapse all, as the reference's.
  if (target) return all
  return withCollapseAll(all, {
    label: sources.labels.collapseAll,
    shortcut: formatShortcut(COLLAPSE_LAYERS_KEYS),
    testId: 'context-collapse-all',
    action: sources.actions.collapseLayers
  })
}

export function useCanvasContextMenu(
  state: () => Omit<
    CanvasMenuState,
    | 'canVectorizeImage'
    | 'canRemoveBackground'
    | 'canGenerateImage'
    | 'canAdjustText'
    | 'canCursorChat'
  >,
  sources: () => Omit<CanvasMenuSources, 'actions'>,
  actions: CanvasMenuActions
): Ref<MenuEntry[]> {
  return computed(() => {
    const current = state()
    return buildCanvasMenu(
      {
        ...current,
        canVectorizeImage: current.hasSelection && actions.canVectorizeImage(),
        // Forevector: Remove background and Generate image (forevector/images).
        canRemoveBackground: current.hasSelection && actions.canRemoveBackground(),
        canGenerateImage: !current.commenting && actions.canGenerateImage(),
        // Forevector: Adjust text for a text layer, and Cursor chat in a room.
        canAdjustText: current.hasSelection && actions.hasText(),
        canCursorChat: actions.canCursorChat()
      },
      { ...sources(), actions }
    )
  })
}
