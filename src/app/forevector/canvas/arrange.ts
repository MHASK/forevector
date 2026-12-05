/**
 * What the canvas does to a selection, as Figma's right-click menu and shortcuts do: copy and
 * paste, duplicate, delete, layer order, framing, hiding; and the same for whole artboards.
 * Element changes are written back as one step to undo, artboard changes as one manifest step.
 */
import { omit } from 'es-toolkit'

import { layerChildren } from './inspect'
import { freeBoardName } from './project'
import {
  boardSpec,
  boardTop,
  commit,
  deleteSelection,
  editManifest,
  project,
  select,
  selectedBoard,
  selectedElement,
  selectedNote
} from './state'

/** What ⌘C copied: an element's markup, or an artboard to repeat. */
let copied: { kind: 'element'; html: string } | { kind: 'board'; board: string } | null = null

export function canPaste(): boolean {
  return copied !== null
}

export function copySelection(): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (element) {
    copied = { kind: 'element', html: element.outerHTML }
    // Outside a secure context the page has no clipboard, though its type says it always does.
    const clipboard = navigator.clipboard as Clipboard | undefined
    void clipboard?.writeText(element.outerHTML).catch(() => undefined)
  } else if (board) copied = { kind: 'board', board }
}

/** Pastes after the selected element, into the selected artboard, or as a new artboard. */
export function paste(): void {
  const clip = copied
  if (!clip) return
  if (clip.kind === 'board') {
    duplicateBoard(clip.board)
    return
  }
  const board = selectedBoard.value
  if (!board) return
  const element = selectedElement.value
  const doc = (element ?? boardTop(board).at(0))?.ownerDocument
  if (!doc) return
  const holder = doc.createElement('template')
  holder.innerHTML = clip.html
  const node = holder.content.firstElementChild
  if (!(node instanceof HTMLElement)) return
  const adopted = doc.importNode(node, true)
  if (element) element.after(adopted)
  else (boardTop(board)[0] ?? doc.body).append(adopted)
  select(board, adopted)
  commit(board)
}

export function duplicateSelection(): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (element && board) {
    const copy = element.cloneNode(true) as HTMLElement
    element.after(copy)
    select(board, copy)
    commit(board)
  } else if (board) duplicateBoard(board)
}

export function deleteSelected(): void {
  if (selectedElement.value) deleteSelection()
  else if (selectedBoard.value) deleteBoard(selectedBoard.value)
  else if (selectedNote.value) deleteNote(selectedNote.value)
}

export function deleteNote(id: string): void {
  editManifest((current) => {
    current.manifest.notes = omit(current.manifest.notes, [id])
    for (const page of current.manifest.pages ?? []) {
      page.notes = page.notes.filter((note) => note !== id)
    }
  })
  select(null)
}

export type Order = 'front' | 'forward' | 'backward' | 'back'

/** Moves the element among its siblings: later in the page is in front, as in the layers list. */
export function reorderSelection(order: Order): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  const parent = element?.parentElement
  if (!element || !board || !parent) return
  const siblings = layerChildren(parent)
  const at = siblings.indexOf(element)
  if (order === 'front') siblings.at(-1)?.after(element)
  else if (order === 'back') siblings[0]?.before(element)
  else if (order === 'forward') siblings[at + 1]?.after(element)
  else siblings[at - 1]?.before(element)
  commit(board)
}

/** Wraps the element in a new frame (a stack around it), selected, as ⌥⌘G frames a selection. */
export function frameSelection(): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board) return
  const frame = element.ownerDocument.createElement('div')
  frame.style.setProperty('display', 'flex')
  frame.style.setProperty('flex-direction', 'column')
  element.before(frame)
  frame.append(element)
  select(board, frame)
  commit(board)
}

/** The inline display an element had before Hide, so Show gives it back. */
const SHOWN_DISPLAY = 'data-fv-display'

export function isHidden(element: HTMLElement): boolean {
  return element.hasAttribute(SHOWN_DISPLAY)
}

export function toggleHidden(): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board) return
  if (isHidden(element)) {
    const display = element.getAttribute(SHOWN_DISPLAY)
    element.removeAttribute(SHOWN_DISPLAY)
    if (display) element.style.setProperty('display', display)
    else element.style.removeProperty('display')
  } else {
    element.setAttribute(SHOWN_DISPLAY, element.style.getPropertyValue('display'))
    element.style.setProperty('display', 'none')
  }
  commit(board)
}

/** A copy of the artboard to its right, selected. */
export function duplicateBoard(board: string): void {
  const spec = boardSpec(board)
  const source = project.value?.files.get(board)?.source
  if (!spec || source === undefined) return
  let name = ''
  editManifest((current) => {
    const title = `${spec.title ?? board} copy`
    name = freeBoardName(current, title)
    current.manifest.boards[name] = { ...structuredClone(spec), title, x: spec.x + spec.w + 40 }
    current.manifest.order = [...(current.manifest.order ?? []), name]
    current.files.set(name, { name, source, dirty: true })
    for (const page of current.manifest.pages ?? []) {
      if (page.boards.includes(board)) page.boards.push(name)
    }
  })
  if (name) select(name)
}

/**
 * Takes the artboard off the canvas as one step to undo. Its file stays in the folder, so the
 * work is never lost to a slip; undo puts it back.
 */
export function deleteBoard(board: string): void {
  editManifest((current) => {
    current.manifest.boards = omit(current.manifest.boards, [board])
    current.manifest.order = (current.manifest.order ?? []).filter((name) => name !== board)
    for (const page of current.manifest.pages ?? []) {
      page.boards = page.boards.filter((name) => name !== board)
    }
  })
  select(null)
}
