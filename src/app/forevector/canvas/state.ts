import { computed, ref, shallowRef, triggerRef } from 'vue'

/**
 * The artboard canvas's state: the open project, the camera, the tool, and what is selected,
 * hovered, or being typed in. Artboards render as live HTML in frames the canvas owns, so the
 * selection holds the very elements on screen, and every edit writes the artboard's file back.
 */
import type { Vector } from '@onnich/scene-graph/primitives'
import { errorMessage } from '@onnich/std/errors'

import { canWrite } from './files'
import { layerChildren, projectFonts, textStyles, themeColors, type TextStyle } from './inspect'
import {
  projectPages,
  saveProject,
  writeBoardBody,
  type BoardSpec,
  type CanvasManifest,
  type CanvasProject
} from './project'
import { unionRect, type Rect } from './rect'
import type { CanvasTool } from './tools'

export type { CanvasTool } from './tools'
export type CanvasViewMode = 'canvas' | 'focused'
export type PanelTab = 'properties' | 'code' | 'tweaks'
export type SaveState = 'saved' | 'saving' | 'unsaved' | 'memory'

export const MIN_ZOOM = 0.02
export const MAX_ZOOM = 32

export const project = shallowRef<CanvasProject | null>(null)
export const projectError = shallowRef<string | null>(null)
export const pageId = shallowRef('page-1')
export const viewMode = shallowRef<CanvasViewMode>('canvas')
export const focusedBoard = shallowRef<string | null>(null)
export const focusFit = shallowRef<'fill' | 'fit'>('fit')
/** The world point at the viewport's top-left corner, and the scale from world to screen. */
export const camera = ref({ x: 0, y: 0, zoom: 1 })
export const viewportSize = ref({ width: 1, height: 1 })
export const tool = shallowRef<CanvasTool>('SELECT')
/** The hand tool held with the space bar, which lets go back to the tool before it. */
export const spacePanning = shallowRef(false)
export const panelOpen = shallowRef(true)
export const panelTab = shallowRef<PanelTab>('properties')
export const saveState = shallowRef<SaveState>('memory')
/** View only, as a team canvas shared to view: every edit below stops here, whoever asks. */
export const readOnly = shallowRef(false)

/** The artboard the selection is in; with no element selected, the artboard itself. */
export const selectedBoard = shallowRef<string | null>(null)
export const selectedElement = shallowRef<HTMLElement | null>(null)
export const selectedNote = shallowRef<string | null>(null)
export const hovered = shallowRef<{ board: string; element: HTMLElement } | null>(null)
export const editingElement = shallowRef<HTMLElement | null>(null)

/** Bumped after an edit, so values read from the live elements are read again. */
export const revision = shallowRef(0)
/**
 * Something on the canvas is being dragged (an artboard, a note, an element): what is on disk
 * waits, or it would put the thing back where it was mid-drag.
 */
export const dragging = shallowRef(false)
/** Counts saves begun, so a read of the disk that a save overtook is dropped. */
let saves = 0

/** Changes when anything changes here (an edit, a drag, a save): a read of the disk that
 * started before it is stale. */
export function localMark(): string {
  return `${revision.value}:${saves}`
}
/** Each artboard's frame, by file name, once it has loaded. */
export const frames = shallowRef(new Map<string, HTMLIFrameElement>())
/** Bumped per artboard when its file changes underneath the frame, which then loads it again. */
export const boardVersions = shallowRef(new Map<string, number>())

/** The project's type scale, colors, and fonts, read again a moment after the artboards change. */
export const scan = shallowRef<{ styles: TextStyle[]; colors: string[]; fonts: string[] }>({
  styles: [],
  colors: [],
  fonts: []
})
let scanTimer: ReturnType<typeof setTimeout> | undefined
/** How long the scan of text styles and colors waits after an edit, so a burst of edits scans once. */
const SCAN_DELAY_MS = 250

function scheduleScan(): void {
  clearTimeout(scanTimer)
  scanTimer = setTimeout(() => {
    const roots = allBodies()
    scan.value = {
      styles: textStyles(roots),
      colors: themeColors(roots),
      fonts: projectFonts(roots)
    }
  }, SCAN_DELAY_MS)
}

export function bump(): void {
  revision.value++
  scheduleScan()
}

export const pages = computed(() => {
  // The manifest is plain data: an edit to its pages shows through the revision.
  void revision.value
  return project.value ? projectPages(project.value) : []
})
export const currentPage = computed(
  () => pages.value.find((page) => page.id === pageId.value) ?? pages.value.at(0) ?? null
)

/** The artboards on the current page, in the project's order. */
export const pageBoards = computed<string[]>(() => {
  void revision.value
  const current = currentPage.value
  const manifest = project.value?.manifest
  if (!current || !manifest) return []
  const onPage = new Set(current.boards)
  const order = manifest.order ?? Object.keys(manifest.boards)
  const listed = order.filter((name) => onPage.has(name) && manifest.boards[name])
  const rest = current.boards.filter((name) => !listed.includes(name) && manifest.boards[name])
  return [...listed, ...rest]
})

export const pageNotes = computed<string[]>(() => {
  void revision.value
  const manifest = project.value?.manifest
  return (currentPage.value?.notes ?? []).filter((id) => manifest?.notes[id])
})

export function boardSpec(name: string): BoardSpec | null {
  return project.value?.manifest.boards[name] ?? null
}

/** The element an artboard's content starts at: its frame's body. */
export function boardBody(name: string): HTMLElement | null {
  return frames.value.get(name)?.contentDocument?.body ?? null
}

/** The artboard's top layers: the body's children, which the layer list starts from. */
export function boardTop(name: string): Element[] {
  const body = boardBody(name)
  return body ? layerChildren(body) : []
}

export function allBodies(): Element[] {
  return [...frames.value.values()]
    .map((frame) => frame.contentDocument?.body)
    .filter((body): body is HTMLElement => !!body)
}

export function boardOf(element: Element): string | null {
  for (const [name, frame] of frames.value) {
    if (frame.contentDocument === element.ownerDocument) return name
  }
  return null
}

/** Where an element sits under its page's body: the index of each ancestor among its siblings. */
export function pathOf(element: Element): number[] {
  const path: number[] = []
  for (let at = element; at.parentElement; at = at.parentElement) {
    if (at.localName === 'body') break
    path.unshift([...at.parentElement.children].indexOf(at))
  }
  return path
}

export function atPath(body: HTMLElement, path: number[]): HTMLElement | null {
  let at: Element | undefined = body
  for (const index of path) at = at?.children.item(index) ?? undefined
  return at instanceof (body.ownerDocument.defaultView ?? window).HTMLElement ? at : null
}

/** The element to select again once its artboard's frame has reloaded (after an undo). */
let reselect: { board: string; path: number[] } | null = null

export function registerFrame(name: string, frame: HTMLIFrameElement): void {
  frames.value.set(name, frame)
  triggerRef(frames)
  const body = frame.contentDocument?.body
  if (reselect?.board === name && body) {
    const element = atPath(body, reselect.path)
    reselect = null
    if (element && selectedBoard.value === name) select(name, element)
  }
  bump()
}

export function unregisterFrame(name: string, frame: HTMLIFrameElement): void {
  if (frames.value.get(name) !== frame) return
  frames.value.delete(name)
  triggerRef(frames)
}

export function select(board: string | null, element: HTMLElement | null = null): void {
  if (editingElement.value && editingElement.value !== element) stopEditing()
  selectedNote.value = null
  selectedBoard.value = board
  // The artboard's body is the artboard itself.
  selectedElement.value = element && element.localName !== 'body' ? element : null
}

export function selectNote(id: string | null): void {
  stopEditing()
  selectedBoard.value = null
  selectedElement.value = null
  selectedNote.value = id
}

export function clearSelection(): void {
  select(null)
  selectedNote.value = null
}

/** One step to undo: an artboard's file, or the manifest (pages, artboards' places, notes). */
type Change =
  | { kind: 'board'; board: string; before: string; after: string }
  | { kind: 'manifest'; before: CanvasManifest; after: CanvasManifest }
const undoStack: Change[] = []
const redoStack: Change[] = []

/** What can be undone and redone, put away while another canvas tab is in front. */
export interface CanvasHistory {
  undo: Change[]
  redo: Change[]
}

export const takeHistory = (): CanvasHistory => ({ undo: [...undoStack], redo: [...redoStack] })
export function putHistory(history: CanvasHistory): void {
  undoStack.length = 0
  redoStack.length = 0
  for (const change of history.undo) undoStack.push(change)
  for (const change of history.redo) redoStack.push(change)
}
const UNDO_LIMIT = 200

/** Writes an artboard's live body back to its file, as one step to undo. */
export function commit(board: string): void {
  // Whatever changed the artboard's live copy is put back from its file.
  if (readOnly.value) return reloadBoard(board)
  const file = project.value?.files.get(board)
  const body = boardBody(board)
  if (!file || !body) return
  const after = writeBoardBody(file.source, body)
  if (after === file.source) {
    bump()
    return
  }
  remember({ kind: 'board', board, before: file.source, after })
  file.source = after
  file.dirty = true
  bump()
  scheduleSave()
}

export function reloadBoard(board: string): void {
  const versions = boardVersions.value
  versions.set(board, (versions.get(board) ?? 0) + 1)
  triggerRef(boardVersions)
}

function applySource(board: string, source: string): void {
  const file = project.value?.files.get(board)
  if (!file) return
  file.source = source
  file.dirty = true
  if (selectedBoard.value === board) {
    const element = selectedElement.value
    reselect = element ? { board, path: pathOf(element) } : null
    select(board)
  }
  reloadBoard(board)
  bump()
  scheduleSave()
}

function remember(change: Change): void {
  undoStack.push(change)
  if (undoStack.length > UNDO_LIMIT) undoStack.shift()
  redoStack.length = 0
}

function applyManifest(manifest: CanvasManifest): void {
  const current = project.value
  if (!current) return
  current.manifest = structuredClone(manifest)
  clearSelection()
  // The page shown may be the one the step took away; the first page stands in for it.
  if (!projectPages(current).some((page) => page.id === pageId.value)) {
    pageId.value = projectPages(current)[0]?.id ?? 'page-1'
  }
  markManifestChanged()
}

function apply(change: Change, side: 'before' | 'after'): void {
  if (change.kind === 'board') applySource(change.board, change[side])
  else applyManifest(change[side])
}

export function undo(): void {
  if (readOnly.value) return
  const change = undoStack.pop()
  if (!change) return
  redoStack.push(change)
  apply(change, 'before')
}

export function redo(): void {
  if (readOnly.value) return
  const change = redoStack.pop()
  if (!change) return
  undoStack.push(change)
  apply(change, 'after')
}

/**
 * Changes the manifest (pages, where artboards sit, notes) as one step to undo, as Figma undoes
 * adding, renaming, moving and deleting pages.
 */
export function editManifest(change: (project: CanvasProject) => void): void {
  const current = project.value
  if (!current || readOnly.value) return
  const before = structuredClone(current.manifest)
  change(current)
  const after = structuredClone(current.manifest)
  // A change that changed nothing (the last page kept, a name as it was) is no step to undo.
  if (JSON.stringify(after) === JSON.stringify(before)) return
  remember({ kind: 'manifest', before, after })
  markManifestChanged()
}

/** Sets one CSS property on the selected element and writes the artboard back. */
export function setStyle(property: string, value: string | null): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board || readOnly.value) return
  if (value === null || value === '') element.style.removeProperty(property)
  else element.style.setProperty(property, value)
  commit(board)
}

/** Several properties as one step. */
export function setStyles(values: Record<string, string | null>): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board || readOnly.value) return
  for (const [property, value] of Object.entries(values)) {
    if (value === null || value === '') element.style.removeProperty(property)
    else element.style.setProperty(property, value)
  }
  commit(board)
}

export function editElement(change: (element: HTMLElement) => void): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board || readOnly.value) return
  change(element)
  commit(board)
}

export function startEditing(element: HTMLElement): void {
  if (readOnly.value) return
  stopEditing()
  element.setAttribute('contenteditable', 'plaintext-only')
  element.setAttribute('spellcheck', 'false')
  element.setAttribute('data-fv-editing', '')
  editingElement.value = element
  element.focus()
  const doc = element.ownerDocument
  const range = doc.createRange()
  range.selectNodeContents(element)
  const selection = doc.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

export function stopEditing(): void {
  const element = editingElement.value
  if (!element) return
  editingElement.value = null
  for (const attribute of ['contenteditable', 'spellcheck', 'data-fv-editing']) {
    element.removeAttribute(attribute)
  }
  element.ownerDocument.getSelection()?.removeAllRanges()
  const board = boardOf(element)
  if (board) commit(board)
}

export function deleteSelection(): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board || readOnly.value) return
  const parent = element.parentElement
  element.remove()
  select(board, parent && parent.localName !== 'body' ? parent : null)
  commit(board)
}

/** Enter goes into the selection, Shift+Enter out of it, Tab to the next layer beside it. */
export function selectRelative(direction: 'child' | 'parent' | 'next' | 'previous'): void {
  const board = selectedBoard.value
  const element = selectedElement.value
  if (!board) return
  if (!element) {
    if (direction === 'child') {
      const first = boardTop(board).at(0)
      if (first) select(board, first as HTMLElement)
    }
    return
  }
  if (direction === 'child') {
    const first = layerChildren(element).at(0)
    if (first) select(board, first as HTMLElement)
  } else if (direction === 'parent') {
    const parent = element.parentElement
    select(board, parent && parent.localName !== 'body' ? parent : null)
  } else {
    const siblings = element.parentElement ? layerChildren(element.parentElement) : []
    const at = siblings.indexOf(element)
    const next = siblings.at(
      (at + (direction === 'next' ? 1 : -1) + siblings.length) % siblings.length
    )
    if (next) select(board, next as HTMLElement)
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
/** How long saving waits after an edit: typing in a field writes the files once, not per key. */
const SAVE_DELAY_MS = 500

async function save(current: CanvasProject): Promise<void> {
  saves++
  saveState.value = 'saving'
  try {
    await saveProject(current)
    saveState.value = 'saved'
  } catch (error) {
    saveState.value = 'unsaved'
    projectError.value = errorMessage(error)
  }
}

export function scheduleSave(): void {
  const current = project.value
  if (!current) return
  if (!canWrite(current.source)) {
    saveState.value = 'memory'
    return
  }
  saveState.value = 'unsaved'
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void save(current), SAVE_DELAY_MS)
}

export function markManifestChanged(): void {
  if (project.value) project.value.manifestDirty = true
  bump()
  scheduleSave()
}

export function openProject(next: CanvasProject): void {
  stopEditing()
  clearSelection()
  undoStack.length = 0
  redoStack.length = 0
  frames.value = new Map()
  boardVersions.value = new Map()
  project.value = next
  projectError.value = null
  pageId.value = projectPages(next)[0]?.id ?? 'page-1'
  viewMode.value = next.manifest.launch?.view === 'focused' ? 'focused' : 'canvas'
  focusedBoard.value = pageBoards.value[0] ?? null
  saveState.value = canWrite(next.source) ? 'saved' : 'memory'
  bump()
}

// Camera.

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/** Zooms by `factor` keeping the world point under the screen point where it is. */
export function zoomAt(screenX: number, screenY: number, factor: number): void {
  const { x, y, zoom } = camera.value
  const next = clampZoom(zoom * factor)
  const worldX = x + screenX / zoom
  const worldY = y + screenY / zoom
  camera.value = { x: worldX - screenX / next, y: worldY - screenY / next, zoom: next }
}

export function setZoom(zoom: number): void {
  const { width, height } = viewportSize.value
  zoomAt(width / 2, height / 2, clampZoom(zoom) / camera.value.zoom)
}

export function panBy(dx: number, dy: number): void {
  const { x, y, zoom } = camera.value
  camera.value = { x: x + dx / zoom, y: y + dy / zoom, zoom }
}

export type { Rect } from './rect'

const FIT_PADDING = 64

export function fitRect(rect: Rect, padding = FIT_PADDING, maxZoom = 1): void {
  const { width, height } = viewportSize.value
  const zoom = clampZoom(
    Math.min(
      (width - padding * 2) / Math.max(rect.w, 1),
      (height - padding * 2) / Math.max(rect.h, 1),
      maxZoom
    )
  )
  camera.value = {
    x: rect.x - (width / zoom - rect.w) / 2,
    y: rect.y - (height / zoom - rect.h) / 2,
    zoom
  }
}

/** Each note's size as the canvas draws it, measured there, so its box fits its text. */
export const noteSizes = shallowRef<Partial<Record<string, { w: number; h: number }>>>({})

/** A note's box on the canvas, which its text sets: as measured, or a guess until it is drawn. */
export const NOTE_TITLE_SIZE = 72
export function noteRect(id: string): Rect | null {
  const note = project.value?.manifest.notes[id]
  if (!note) return null
  // A section's or a slice's box is its own, not its text's.
  if (note.h !== undefined) return { x: note.x, y: note.y, w: note.w ?? 0, h: note.h }
  const measured = noteSizes.value[id]
  if (measured) return { x: note.x, y: note.y, w: measured.w, h: measured.h }
  if (note.kind === 'title1') {
    const size = note.size ?? NOTE_TITLE_SIZE
    const width = note.textWidth ?? Math.min(note.maxW ?? 2400, note.text.length * size * 0.55)
    return { x: note.x, y: note.y, w: width, h: size * 1.2 }
  }
  return { x: note.x, y: note.y, w: note.w ?? 240, h: 160 }
}

export function pageBounds(): Rect | null {
  const rects: Rect[] = []
  for (const name of pageBoards.value) {
    const spec = boardSpec(name)
    if (spec) rects.push({ x: spec.x, y: spec.y, w: spec.w, h: spec.h })
  }
  for (const id of pageNotes.value) {
    const rect = noteRect(id)
    if (rect) rects.push(rect)
  }
  return unionRect(rects)
}

export function zoomToFit(): void {
  const bounds = pageBounds()
  if (bounds) fitRect(bounds, FIT_PADDING, 1)
  else
    camera.value = { x: -viewportSize.value.width / 2, y: -viewportSize.value.height / 2, zoom: 1 }
}

/** The selection's box on the canvas: the element's, the artboard's, or the note's. */
export function selectionRect(): Rect | null {
  void revision.value
  if (selectedNote.value) return noteRect(selectedNote.value)
  const board = selectedBoard.value
  const spec = board ? boardSpec(board) : null
  if (!board || !spec) return null
  const element = selectedElement.value
  if (!element) return { x: spec.x, y: spec.y, w: spec.w, h: spec.h }
  const box = element.getBoundingClientRect()
  return { x: spec.x + box.x, y: spec.y + box.y, w: box.width, h: box.height }
}

export function zoomToSelection(): void {
  const rect = selectionRect()
  if (rect) fitRect(rect, FIT_PADDING, 4)
  else zoomToFit()
}

/** The screen point of a world point. */
export function toScreen(x: number, y: number): Vector {
  const { x: cx, y: cy, zoom } = camera.value
  return { x: (x - cx) * zoom, y: (y - cy) * zoom }
}

export function toWorld(screenX: number, screenY: number): Vector {
  const { x, y, zoom } = camera.value
  return { x: x + screenX / zoom, y: y + screenY / zoom }
}
