import { dropUnsent } from '@/app/forevector/comments/discard'

import {
  canPaste,
  copySelection,
  deleteSelected,
  duplicateSelection,
  frameSelection,
  paste,
  reorderSelection,
  toggleHidden
} from './arrange'
import { viewOnly } from './cloud'
import { closeComment, commentDraft, openThread } from './comments'
import { createComponent } from './components'
import { pickImages } from './image'
import { toggleChat } from './layout'
import { endPen, penPoints } from './pen'
/**
 * The canvas's keyboard: tools, zoom, moving through layers, and undo. Keys typed into an
 * artboard's frame come here too, since the frame's document has its own focus.
 */
import {
  clearSelection,
  editingElement,
  focusedBoard,
  pageBoards,
  redo,
  selectRelative,
  selectedBoard,
  selectedElement,
  selectedNote,
  setZoom,
  spacePanning,
  stopEditing,
  tool,
  undo,
  viewMode,
  camera,
  zoomToFit,
  zoomToSelection
} from './state'
import { toolForKey } from './tools'

function typing(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null
  if (!target) return false
  return (
    target.isContentEditable ||
    target.localName === 'input' ||
    target.localName === 'textarea' ||
    target.localName === 'select'
  )
}

function stepFocused(by: number): void {
  const boards = pageBoards.value
  const at = boards.indexOf(focusedBoard.value ?? '')
  const next = boards[(at + by + boards.length) % boards.length]
  if (next) focusedBoard.value = next
}

/** Keys held with ⌘ or Ctrl: undo and redo, zoom in and out, the chat. */
function commandKey(event: KeyboardEvent, key: string): boolean {
  // Keys typed in an artboard's frame never reach the window's own listener for ⌘.
  if (key === '.') {
    toggleChat()
    return true
  }
  if (event.code === 'KeyK' && event.shiftKey && !event.altKey) {
    pickImages()
    return true
  }
  if (key === 'z') {
    if (event.shiftKey) redo()
    else undo()
    return true
  }
  const arrange = arrangeKey(event, key)
  if (arrange) {
    arrange()
    return true
  }
  if (key === '=' || key === '+') {
    setZoom(camera.value.zoom * 2)
    return true
  }
  if (key === '-') {
    setZoom(camera.value.zoom / 2)
    return true
  }
  return false
}

/**
 * Figma's shortcuts for the selection: copy, paste, duplicate, layer order, frame, create
 * component, hide.
 */
function arrangeKey(event: KeyboardEvent, key: string): (() => void) | null {
  if (key === 'c' && !event.shiftKey && !event.altKey) return copySelection
  if (key === 'v' && !event.shiftKey && !event.altKey && canPaste()) return paste
  if (key === 'd') return duplicateSelection
  if (event.code === 'BracketRight')
    return () => reorderSelection(event.altKey ? 'front' : 'forward')
  if (event.code === 'BracketLeft')
    return () => reorderSelection(event.altKey ? 'back' : 'backward')
  if (event.code === 'KeyG' && event.altKey) return frameSelection
  if (event.code === 'KeyK' && event.altKey) return createComponent
  if (event.code === 'KeyH' && event.shiftKey) return toggleHidden
  return null
}

const ZOOM_KEYS: Record<string, () => void> = {
  Digit1: zoomToFit,
  Digit2: zoomToSelection,
  Digit0: () => setZoom(1)
}

function escape(): void {
  // An open comment card takes Escape alone; the next one leaves the Comment tool.
  if (commentDraft.value || openThread.value) dropUnsent(closeComment)
  else if (tool.value !== 'SELECT') tool.value = 'SELECT'
  else if (selectedBoard.value || selectedNote.value) clearSelection()
  else if (viewMode.value === 'focused') viewMode.value = 'canvas'
}

/** Keys that move through the layers or change the selection. */
function selectionKey(event: KeyboardEvent): boolean {
  if (event.key === 'Escape') escape()
  else if (event.key === 'Enter') selectRelative(event.shiftKey ? 'parent' : 'child')
  else if (event.key === 'Tab' && selectedElement.value)
    selectRelative(event.shiftKey ? 'previous' : 'next')
  else if (event.key === 'Backspace' || event.key === 'Delete') deleteSelected()
  else return false
  return true
}

function plainKey(event: KeyboardEvent): boolean {
  const zoom = event.shiftKey ? ZOOM_KEYS[event.code] : undefined
  if (zoom) {
    zoom()
    return true
  }
  if (viewMode.value === 'focused' && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
    stepFocused(event.key === 'ArrowRight' ? 1 : -1)
    return true
  }
  if (event.key === ' ') {
    spacePanning.value = true
    return true
  }
  if (selectionKey(event)) return true
  const nextTool = toolForKey(event)
  if (!nextTool) return false
  tool.value = nextTool
  return true
}

/** The keys that only look: pan, zoom, fit, copy, deselect, and the Move and Hand tools. */
function viewingKey(event: KeyboardEvent): boolean {
  const key = event.key.toLowerCase()
  if (event.metaKey || event.ctrlKey) return ['=', '+', '-', '0', 'c'].includes(key)
  if (event.shiftKey && (event.code === 'Digit1' || event.code === 'Digit2')) return true
  return [' ', 'escape', 'v', 'h'].includes(key)
}

/** Handles a key for the canvas; returns whether it did, so the caller can stop it. */
export function handleCanvasKey(event: KeyboardEvent): boolean {
  if (editingElement.value) {
    if (event.key !== 'Escape') return false
    stopEditing()
    return true
  }
  if (typing(event)) return false
  // Someone who may only view the canvas moves around it and picks things, but changes nothing.
  if (viewOnly.value && !viewingKey(event)) return true
  // Enter or Escape ends the pen's path, as in Figma, before either does anything else.
  if (penPoints.value.length > 0 && (event.key === 'Enter' || event.key === 'Escape')) {
    endPen(pageBoards.value)
    return true
  }
  const key = event.key.toLowerCase()
  if (event.metaKey || event.ctrlKey) return commandKey(event, key)
  return plainKey(event)
}

export function handleCanvasKeyUp(event: KeyboardEvent): void {
  if (event.key === ' ') spacePanning.value = false
}
