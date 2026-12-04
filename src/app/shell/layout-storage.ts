import { clamp } from 'es-toolkit'
import * as v from 'valibot'

import { IS_BROWSER } from '@open-pencil/core/constants'

import { remToPx, rootFontSize } from './root-font-size'

const EDITOR_LAYOUT_KEY = 'forevector:editor-layout'
/**
 * Forevector: the sidebars open at the measured compact panel's widths whatever the window's
 * width, growing only with the interface size (tokens/tomadora-controls.tokens.json): the right
 * one 281px (280 of content and its 1px edge, 17.5625rem), the left one 251px beside the 57px nav
 * rail, so 308px (19.25rem).
 */
const DEFAULT_LEFT_PANEL_REM = 19.25
const DEFAULT_RIGHT_PANEL_REM = 17.5625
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

/**
 * Forevector: Home's sidebar, which a person drags wider (`FileBrowserLayout.vue`), in rem so it
 * follows the interface size. It opens at the file browser's 240px of content and its 1px edge,
 * which is also its narrowest, as the editor's sidebars keep 240px of content
 * (`EditorWorkspace.vue`); it grows to 400px. The arrow keys move its edge 16px at a time.
 */
export const HOME_SIDEBAR_REM = { initial: 15.0625, min: 15.0625, max: 25, step: 1 } as const
const HOME_SIDEBAR_KEY = 'forevector:home-sidebar'

const homeSidebarSchema = v.pipe(v.string(), v.parseJson(), v.number())

/** A stored width, kept within this build's bounds; anything unreadable is the first width. */
export function parseHomeSidebarWidth(raw: string | null): number {
  const parsed = v.safeParse(homeSidebarSchema, raw)
  if (!parsed.success || !Number.isFinite(parsed.output)) return HOME_SIDEBAR_REM.initial
  return clamp(parsed.output, HOME_SIDEBAR_REM.min, HOME_SIDEBAR_REM.max)
}

export function loadHomeSidebarWidth(): number {
  if (!IS_BROWSER) return HOME_SIDEBAR_REM.initial
  try {
    return parseHomeSidebarWidth(window.localStorage.getItem(HOME_SIDEBAR_KEY))
  } catch {
    return HOME_SIDEBAR_REM.initial
  }
}

export function saveHomeSidebarWidth(rem: number): void {
  if (!IS_BROWSER) return
  window.localStorage.setItem(HOME_SIDEBAR_KEY, JSON.stringify(rem))
}

/**
 * A width in rem as the splitter takes it: percent of the row it sits in, or of the nominal window
 * while that row is unmeasured (hidden behind another tab, or before its first layout).
 */
export function remToRowPercent(rem: number, rowWidth: number): number {
  const width = rowWidth > 0 ? rowWidth : NOMINAL_WINDOW_WIDTH
  return clamp((remToPx(rem) / width) * 100, 0, 100)
}

/** A splitter size, percent of a measured row, back in rem, to a thousandth. */
export function rowPercentToRem(percent: number, rowWidth: number): number {
  return Math.round(((percent / 100) * rowWidth * 1000) / rootFontSize.value) / 1000
}
