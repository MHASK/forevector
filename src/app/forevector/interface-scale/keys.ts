/**
 * Forevector: the interface scale's keys in the desktop app. View › Interface scale's own keys
 * (⌥⇧⌘=, ⌥⇧⌘−, ⌥⇧⌘0) work everywhere. Where no canvas takes the zoom keys, on Home, a New file
 * tab, or Settings, ⌘+, ⌘− and ⌘0 scale the interface, as a browser's do its page; with a
 * document or a canvas project in front they keep zooming the canvas, as in Figma. Each key is
 * taken here, before the editor's on the same key, so the native menu's item for it, which only
 * acts on a key the page left alone, does not act on it as well.
 */
import type { HotkeyChord } from '@tanstack/hotkeys'

import type { EditorShortcut } from '@open-pencil/vue/editor/keyboard'

import { ZOOM_IN_KEYS, ZOOM_OUT_KEY } from '@/app/forevector/editing/zoom'
import { settingsDialogOpen } from '@/app/settings/dialog'
import { appMenuShortcut } from '@/app/shell/menu/shortcut'
import { activeTab } from '@/app/tabs'
import { IS_TAURI } from '@/constants'

import { makeInterfaceLarger, makeInterfaceSmaller, resetInterfaceScale } from './state'

/** Whether a canvas takes the zoom keys: a document or canvas project in front, Settings shut. */
function canvasTakesZoomKeys(): boolean {
  const kind = activeTab.value?.kind
  return !settingsDialogOpen.value && (kind === 'document' || kind === 'canvas')
}

/** Runs `action` and takes the key while no canvas takes it; declines it otherwise. */
function withoutCanvas(action: () => void): () => boolean {
  return () => {
    if (canvasTakesZoomKeys()) return false
    action()
    return true
  }
}

function menuKeys(id: string): HotkeyChord {
  const shortcut = appMenuShortcut(id)
  if (!shortcut) throw new Error(`Menu item '${id}' has no shortcut`)
  return shortcut
}

/** The keys, for the app's keyboard to take before the editor's; none outside the desktop app. */
export function interfaceScaleShortcuts(desktop = IS_TAURI): EditorShortcut[] {
  if (!desktop) return []
  return [
    {
      id: 'interface-scale-zoom-in',
      keys: ZOOM_IN_KEYS,
      global: true,
      run: withoutCanvas(makeInterfaceLarger)
    },
    {
      id: 'interface-scale-zoom-out',
      keys: ZOOM_OUT_KEY,
      global: true,
      run: withoutCanvas(makeInterfaceSmaller)
    },
    {
      id: 'interface-scale-zoom-100',
      keys: menuKeys('view.zoom100'),
      global: true,
      run: withoutCanvas(resetInterfaceScale)
    },
    {
      id: 'interface-scale-larger',
      keys: menuKeys('interface-scale-larger'),
      global: true,
      run: makeInterfaceLarger
    },
    {
      id: 'interface-scale-smaller',
      keys: menuKeys('interface-scale-smaller'),
      global: true,
      run: makeInterfaceSmaller
    },
    {
      id: 'interface-scale-reset',
      keys: menuKeys('interface-scale-reset'),
      global: true,
      run: resetInterfaceScale
    }
  ]
}
