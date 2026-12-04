import type { HotkeyChord } from '@tanstack/hotkeys'

import type { TestId } from '@open-pencil/vue/testing'

import {
  COPY_AS_REACT_KEYS,
  COPY_AS_TAILWIND_KEYS,
  COPY_LINK_KEYS
} from '@/app/forevector/editing/keys'
import { appMenuShortcut } from '@/app/shell/menu/shortcut'

export type CanvasContextActionId =
  | 'copy-as-text'
  | 'copy-as-svg'
  | 'copy-as-png'
  | 'copy-link'
  | 'copy-as-jsx'
  | 'copy-as-css' // Forevector: Dev Mode's CSS for the selection
  // Forevector: the Code panel's Tailwind, React, Vue and HTML (forevector/export/copy-as).
  | 'copy-as-tailwind'
  | 'copy-as-react'
  | 'copy-as-vue'
  | 'copy-as-html'
  | 'copy-node-id'
  | 'copy-xpath'
  | 'copy-properties'
  | 'paste-properties'

export type CanvasContextLabelKey =
  | 'copyAsText'
  | 'copyAsSVG'
  | 'copyAsPNG'
  | 'copyLink'
  | 'copyAsJSX'
  | 'copyAsCSS'
  | 'copyAsTailwind'
  | 'copyAsReact'
  | 'copyAsVue'
  | 'copyAsHTML'
  | 'copyNodeId'
  | 'copyXPath'
  | 'copyProperties'
  | 'pasteProperties'

export type CanvasContextActionMeta = {
  id: CanvasContextActionId
  labelKey: CanvasContextLabelKey
  shortcut?: HotkeyChord
  testId?: TestId
}

export const CANVAS_COPY_AS_GROUP_TEST_ID = 'context-copy-paste-as' satisfies TestId
export const CANVAS_VECTORIZE_TEST_ID = 'context-vectorize' satisfies TestId
// Forevector: Remove background and Generate image, beside Convert to vector (forevector/images).
export const CANVAS_REMOVE_BACKGROUND_TEST_ID = 'context-remove-background' satisfies TestId
export const CANVAS_GENERATE_IMAGE_TEST_ID = 'context-generate-image' satisfies TestId
export const COPY_AS_PNG_SHORTCUT: HotkeyChord = 'Mod+Shift+C'

/**
 * Forevector: Copy as, in groups: the picture (PNG, SVG, text), then the code Dev Mode writes for
 * the selection, then its ids. Copy link left for the menu's top level, beside Copy, as in Figma.
 */
export const CANVAS_COPY_AS_GROUPS = [
  [
    {
      id: 'copy-as-png',
      labelKey: 'copyAsPNG',
      shortcut: COPY_AS_PNG_SHORTCUT,
      testId: 'context-copy-as-png'
    },
    { id: 'copy-as-svg', labelKey: 'copyAsSVG', testId: 'context-copy-as-svg' },
    { id: 'copy-as-text', labelKey: 'copyAsText' }
  ],
  [
    { id: 'copy-as-css', labelKey: 'copyAsCSS', testId: 'context-copy-as-css' },
    // Forevector: the reference's ⌥T and ⌥R (forevector/editing/shortcuts).
    {
      id: 'copy-as-tailwind',
      labelKey: 'copyAsTailwind',
      shortcut: COPY_AS_TAILWIND_KEYS,
      testId: 'context-copy-as-tailwind'
    },
    {
      id: 'copy-as-react',
      labelKey: 'copyAsReact',
      shortcut: COPY_AS_REACT_KEYS,
      testId: 'context-copy-as-react'
    },
    { id: 'copy-as-vue', labelKey: 'copyAsVue', testId: 'context-copy-as-vue' },
    { id: 'copy-as-html', labelKey: 'copyAsHTML', testId: 'context-copy-as-html' },
    { id: 'copy-as-jsx', labelKey: 'copyAsJSX', testId: 'context-copy-as-jsx' }
  ],
  [
    { id: 'copy-node-id', labelKey: 'copyNodeId' },
    { id: 'copy-xpath', labelKey: 'copyXPath' }
  ]
] satisfies CanvasContextActionMeta[][]

/** Forevector: Copy link, at the canvas menu's top level after Copy and Cut. */
export const CANVAS_COPY_LINK_ACTION = {
  id: 'copy-link',
  labelKey: 'copyLink',
  shortcut: COPY_LINK_KEYS,
  testId: 'context-copy-link'
} satisfies CanvasContextActionMeta

/** Forevector: Copy and Paste properties, their own group of the canvas menu, after the pastes. */
export const CANVAS_PROPERTIES_ACTIONS = [
  {
    id: 'copy-properties',
    labelKey: 'copyProperties',
    shortcut: appMenuShortcut('copy-properties'),
    testId: 'context-copy-properties'
  },
  {
    id: 'paste-properties',
    labelKey: 'pasteProperties',
    shortcut: appMenuShortcut('paste-properties'),
    testId: 'context-paste-properties'
  }
] satisfies CanvasContextActionMeta[]
