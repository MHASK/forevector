import { clamp } from 'es-toolkit'
import * as v from 'valibot'

import { IS_BROWSER } from '@open-pencil/core/constants'

import { remToPx } from './root-font-size'

const EDITOR_LAYOUT_KEY = 'forevector:editor-layout'
/**
 * Forevector matches Figma UI3's chrome: both sidebars open at 241px (15.0625rem) whatever the
 * window's width, growing only with the interface size (tokens/figma-ui3-layout.json). The left one
 * also holds the 57px nav rail, so it opens at 298px.
 */
const DEFAULT_LEFT_PANEL_REM = 18.625
const DEFAULT_RIGHT_PANEL_REM = 15.0625
/** The window width a layout is made for before there is a window, as in tests. */
const NOMINAL_WINDOW_WIDTH = 1280

/** Left panel, canvas, and right panel, in percent of the window, as the splitter takes them. */
function defaultEditorLayout(): number[] {
  const width = IS_BROWSER && window.innerWidth > 0 ? window.innerWidth : NOMINAL_WINDOW_WIDTH
  // Within the panels' own limits in EditorWorkspace.vue.
  const left = clamp((remToPx(DEFAULT_LEFT_PANEL_REM) / width) * 100, 10, 30)
  const right = clamp((remToPx(DEFAULT_RIGHT_PANEL_REM) / width) * 100, 10, 30)
  return [left, 100 - left - right, right]
}

const editorLayoutSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.strictTuple([v.number(), v.number(), v.number()])
)

export function loadEditorLayout(): number[] {
  if (!IS_BROWSER) return defaultEditorLayout()
  try {
    const parsed = v.safeParse(editorLayoutSchema, window.localStorage.getItem(EDITOR_LAYOUT_KEY))
    return parsed.success ? parsed.output : defaultEditorLayout()
  } catch {
    return defaultEditorLayout()
  }
}

export function saveEditorLayout(layout: number[]): void {
  if (!IS_BROWSER) return
  window.localStorage.setItem(EDITOR_LAYOUT_KEY, JSON.stringify(layout))
}
