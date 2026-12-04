import type { Editor, EditorState } from '@open-pencil/core'

import type { CanvasRenderLayer } from './types'

type RenderLoopOptions = {
  layer?: CanvasRenderLayer
  getRenderState?: () => EditorState
  shouldSuspendRender?: () => boolean
}

type EditorRenderScheduler = {
  schedule: (callback: () => void) => void
  cancel: (callback: () => void) => void
  /** Forevector: runs `callback` at the next frame, before the frame draws. */
  scheduleFirst: (callback: () => void) => void
}

const renderSchedulers = new WeakMap<Editor, EditorRenderScheduler>()

function getRenderScheduler(editor: Editor): EditorRenderScheduler {
  const existing = renderSchedulers.get(editor)
  if (existing) return existing

  let frameId: number | null = null
  const callbacks = new Set<() => void>()
  const firstCallbacks = new Set<() => void>()

  function flush() {
    // Forevector: input held for the frame applies first, so the frame draws it; what it asks
    // to draw joins this frame, as the frame is still scheduled meanwhile.
    const first = [...firstCallbacks]
    firstCallbacks.clear()
    for (const callback of first) callback()
    frameId = null
    const pending = [...callbacks]
    callbacks.clear()
    for (const callback of pending) callback()
  }

  const scheduler = {
    schedule(callback: () => void) {
      callbacks.add(callback)
      if (frameId !== null) return
      frameId = requestAnimationFrame(flush)
    },
    cancel(callback: () => void) {
      callbacks.delete(callback)
      firstCallbacks.delete(callback)
      if (callbacks.size === 0 && firstCallbacks.size === 0 && frameId !== null) {
        cancelAnimationFrame(frameId)
        frameId = null
      }
    },
    scheduleFirst(callback: () => void) {
      firstCallbacks.add(callback)
      if (frameId !== null) return
      frameId = requestAnimationFrame(flush)
    }
  }

  renderSchedulers.set(editor, scheduler)
  return scheduler
}

/**
 * Forevector: runs `callback` at the editor's next frame, before its canvases draw, so input that
 * waits for the frame is drawn by it. `cancelBeforeNextFrame` takes it back.
 */
export function runBeforeNextFrame(editor: Editor, callback: () => void): void {
  getRenderScheduler(editor).scheduleFirst(callback)
}

export function cancelBeforeNextFrame(editor: Editor, callback: () => void): void {
  getRenderScheduler(editor).cancel(callback)
}

function shouldScheduleForSelection(layer: CanvasRenderLayer | undefined) {
  return layer !== 'scene'
}

export function createCanvasRenderLoop(
  editor: Editor,
  renderNow: () => void,
  options: RenderLoopOptions = {}
) {
  const getRenderState = options.getRenderState ?? (() => editor.state)
  const scheduler = getRenderScheduler(editor)
  let dirty = true
  let frameScheduled = false
  let lastRenderVersion = -1
  let lastCanvasVersion = -1
  let lastSelectedIds: Set<string> | null = null

  function renderFrame() {
    frameScheduled = false
    const state = getRenderState()
    if (options.shouldSuspendRender?.() === true) {
      dirty = true
      scheduleFrame()
      return
    }

    const versionChanged = state.renderVersion !== lastRenderVersion
    const sceneChanged = state.canvasVersion !== lastCanvasVersion
    const selectionChanged = state.selectedIds !== lastSelectedIds
    if (dirty || versionChanged || sceneChanged || selectionChanged) {
      dirty = false
      renderNow()
    }
  }

  const scheduleFrame = () => {
    if (frameScheduled) return
    frameScheduled = true
    scheduler.schedule(renderFrame)
  }

  const scheduleDirtyFrame = () => {
    dirty = true
    scheduleFrame()
  }

  const unsubscribe = [
    editor.onEditorEvent('render:requested', scheduleDirtyFrame),
    editor.onEditorEvent('viewport:changed', scheduleFrame),
    editor.onEditorEvent('repaint:requested', scheduleDirtyFrame)
  ]

  if (shouldScheduleForSelection(options.layer)) {
    unsubscribe.push(editor.onEditorEvent('selection:changed', scheduleFrame))
  }

  function markRendered() {
    const state = getRenderState()
    lastRenderVersion = state.renderVersion
    lastCanvasVersion = state.canvasVersion
    lastSelectedIds = state.selectedIds
  }

  function pause() {
    for (const off of unsubscribe) off()
    if (frameScheduled) {
      scheduler.cancel(renderFrame)
      frameScheduled = false
    }
  }

  return {
    pause,
    markRendered,
    markDirty() {
      dirty = true
      scheduleFrame()
    }
  }
}
