import { useEditorKeyboard, type EditorShortcut } from '@open-pencil/vue/editor/keyboard'

import { isCloudBinding } from '@/app/cloud/integration'
import {
  copySelectionProperties,
  pasteClipboardProperties
} from '@/app/editor/clipboard/properties'
import { requestRenameSelection } from '@/app/editor/selection/rename-dialog'
import { commentEscapeShortcuts } from '@/app/forevector/comments/escape'
import { toggleCommentsWithToast } from '@/app/forevector/comments/visibility'
import { objectShortcuts } from '@/app/forevector/editing/objects'
import { editingShortcuts } from '@/app/forevector/editing/shortcuts'
import { openBulkExport } from '@/app/forevector/export/bulk'
import { commitsVersions, openSaveVersion } from '@/app/forevector/git/version'
import { DEV_MODE_SHORTCUT, toggleDevMode } from '@/app/forevector/inspect/mode'
import { interfaceScaleShortcuts } from '@/app/forevector/interface-scale/keys'
import { motionTimelineHoldsKey } from '@/app/forevector/motion/keys'
import { cursorChatShortcuts } from '@/app/forevector/presence/chat/keys'
import { followShortcuts } from '@/app/forevector/presence/follow-keys'
import { openLayerSearch } from '@/app/forevector/search/state'
import { textShortcuts } from '@/app/forevector/text/menu'
import { openSettingsDialog } from '@/app/settings/dialog'
import { setSnappingPreference } from '@/app/settings/preferences/apply'
import type { KeyboardShortcutOptions } from '@/app/shell/keyboard/types'
import { createSaveMenuActions } from '@/app/shell/menu/save-actions'
import { appMenuShortcut } from '@/app/shell/menu/shortcut'

/**
 * The app's keys beside the editor's: files, tabs, panels, and app-wide toggles. Saving is global,
 * as in Figma: held back while text is edited or a field has focus, Mod+S would reach the browser,
 * which offers to save the page instead.
 */
export function appShortcuts(options: KeyboardShortcutOptions): EditorShortcut[] {
  const { store, actions } = options
  // The menus' save actions, which commit a field being typed in before writing the file.
  const saving = createSaveMenuActions()
  const menuKeys = (id: string) => {
    const shortcut = appMenuShortcut(id)
    if (!shortcut) throw new Error(`Menu item '${id}' has no shortcut`)
    return shortcut
  }
  return [
    {
      id: 'copy-properties',
      keys: menuKeys('copy-properties'),
      run: () => void copySelectionProperties(store)
    },
    {
      id: 'paste-properties',
      keys: menuKeys('paste-properties'),
      run: () => void pasteClipboardProperties(store)
    },
    // Forevector: ⇧⌘E opens Export…, every layer with export settings, as in Figma.
    {
      id: 'export-all',
      keys: menuKeys('export-all'),
      run: () => openBulkExport(store)
    },
    // Forevector: ⇧D goes into Dev Mode and back, as in Figma.
    { id: 'toggle-dev-mode', keys: DEV_MODE_SHORTCUT, run: toggleDevMode },
    {
      id: 'save-as',
      keys: menuKeys('save-as'),
      run: saving['save-as'],
      global: true
    },
    {
      id: 'save-version',
      keys: menuKeys('save-version'),
      run: () => {
        // Forevector: a file in a git folder commits its versions (forevector/git/version.ts).
        if (isCloudBinding(store.getStorageBinding()) || commitsVersions(store)) {
          openSaveVersion(store)
        }
      }
    },
    {
      id: 'toggle-preview',
      keys: menuKeys('toggle-preview'),
      run: () => actions.togglePlay(),
      view: true
    },
    {
      id: 'toggle-rulers',
      keys: menuKeys('view-rulers'),
      run: () => {
        store.state.showRulers = !store.state.showRulers
        store.requestRepaint()
      }
    },
    {
      id: 'toggle-multiplayer-cursors',
      keys: menuKeys('view-multiplayer-cursors'),
      run: () => {
        store.state.showRemoteCursors = !store.state.showRemoteCursors
        store.requestRepaint()
      }
    },
    {
      id: 'toggle-pixel-grid-snap',
      keys: menuKeys('snap-pixel-grid'),
      run: () => setSnappingPreference('pixelGrid', !store.state.snappingPreferences.pixelGrid)
    },
    { id: 'toggle-ui', keys: menuKeys('toggle-ui'), run: actions.toggleUI },
    {
      id: 'split-right',
      keys: menuKeys('view-split-right'),
      run: () => {
        if (store.visiblePaneCount.value < store.panes.maxVisiblePanes)
          store.splitPane(store.activePaneId.value, 'horizontal')
      }
    },
    { id: 'toggle-ai', keys: menuKeys('toggle-ai'), run: actions.toggleAI },
    // Forevector: ⇧C says "Comments hidden" or "Comments shown" (forevector/comments/visibility.ts).
    {
      id: 'toggle-comments',
      keys: menuKeys('view-comments'),
      run: toggleCommentsWithToast
    },
    {
      id: 'open-settings',
      keys: menuKeys('settings'),
      run: () => openSettingsDialog(),
      global: true
    },
    { id: 'close-tab', keys: menuKeys('close'), run: options.closeActiveTab },
    { id: 'new-design', keys: menuKeys('new'), run: options.createTab },
    { id: 'new-tab', keys: menuKeys('new-tab'), run: options.openNewFileTab },
    {
      id: 'next-tab',
      keys: menuKeys('next-tab'),
      run: () => options.switchAdjacentTab(1),
      global: true
    },
    {
      id: 'previous-tab',
      keys: menuKeys('previous-tab'),
      run: () => options.switchAdjacentTab(-1),
      global: true
    },
    {
      id: 'rename-selection',
      keys: menuKeys('selection.rename'),
      run: () => requestRenameSelection(store)
    },
    {
      id: 'save',
      keys: menuKeys('save'),
      run: saving.save,
      global: true
    },
    { id: 'open-file', keys: menuKeys('open'), run: options.openFileDialog },
    // An open comment card takes Escape first; with none open the editor's Escape runs.
    // Forevector: one step per press: "Discard changes?" for unsent text, then the card, then the
    // comments search, then the Comment tool, keeping the selection (forevector/comments/escape.ts).
    ...commentEscapeShortcuts(store),
    // Forevector: then Escape stops following, before the editor's clears the selection.
    ...followShortcuts(),
    // Forevector: Find and replace, in the layers panel (forevector/search).
    { id: 'find', keys: 'Mod+F', run: () => openLayerSearch(store) },
    // Forevector: Resize to fit, Paste over selection, Paste to replace, Collapse layers, Layout
    // guides, and Copy link (forevector/editing).
    ...editingShortcuts(store),
    // Forevector: Text › Strikethrough, Alignment and Adjust, and Object › Swap fill and stroke,
    // Remove auto layout and Unlock all (forevector/text, forevector/editing).
    ...textShortcuts(store),
    ...objectShortcuts(store),
    // Forevector: `/` opens cursor chat in a room (forevector/presence/chat).
    ...cursorChatShortcuts(),
    // Forevector: the desktop window's interface scale, last so its keys go first: ⌘+, ⌘− and ⌘0
    // where no canvas takes them, and View › Interface scale's (forevector/interface-scale).
    ...interfaceScaleShortcuts()
  ]
}

/** The editor's keyboard from the SDK, with the app's own keys added. */
export function registerKeyboardShortcuts(options: KeyboardShortcutOptions) {
  // Forevector: Motion mode's timeline keeps Delete and Space for its keyframes and playback.
  useEditorKeyboard({ shortcuts: appShortcuts(options), ignore: motionTimelineHoldsKey })
}
