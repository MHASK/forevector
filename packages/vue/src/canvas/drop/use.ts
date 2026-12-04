import { useEventListener } from '@vueuse/core'
import { ref, type Ref } from 'vue'

import type { Editor } from '@open-pencil/core'
import { IMPORTABLE_RASTER_TYPES, isSVGFile, isVideoFile } from '@open-pencil/scene-graph/images'

import { showSwapTarget, swapDropTarget } from '#vue/canvas/drop/swap'
import { cycleSafeTarget, findMoveDropTarget } from '#vue/shared/input/drop-target'

const COMPONENT_MIME = 'application/x-openpencil-component'

function hasComponentData(e: DragEvent): boolean {
  return e.dataTransfer?.types.includes(COMPONENT_MIME) ?? false
}

function dropPoint(e: DragEvent, canvas: HTMLCanvasElement, editor: Editor) {
  const rect = canvas.getBoundingClientRect()
  return editor.screenToCanvas(e.clientX - rect.left, e.clientY - rect.top)
}

function componentDropPlacement(componentId: string, cx: number, cy: number, editor: Editor) {
  const component = editor.graph.getNode(componentId)
  if (component?.type !== 'COMPONENT') return null

  // An instance never lands inside its own component; Figma puts it in the nearest frame that can hold it.
  const dragged = new Set([componentId])
  const target = cycleSafeTarget(findMoveDropTarget(cx, cy, editor, dragged), [componentId], editor)
  const parentId = target?.id ?? editor.state.currentPageId
  const parentOffset =
    parentId === editor.state.currentPageId
      ? { x: 0, y: 0 }
      : editor.graph.getAbsolutePosition(parentId)
  return {
    parentId,
    x: cx - parentOffset.x - component.width / 2,
    y: cy - parentOffset.y - component.height / 2
  }
}

export function useCanvasDrop(
  canvasRef: Ref<HTMLCanvasElement | null>,
  editor: Editor,
  onActivate?: () => void
) {
  const isDraggingOver = ref(false)

  useEventListener(canvasRef, 'dragover', (e: DragEvent) => {
    if (!hasComponentData(e) && !hasFileData(e)) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    isDraggingOver.value = true
    // Forevector: ⌥ over an instance outlines the one the drop swaps.
    const canvas = canvasRef.value
    if (canvas && hasComponentData(e)) {
      const point = dropPoint(e, canvas, editor)
      showSwapTarget(editor, e.altKey ? swapDropTarget(editor, point.x, point.y, e.metaKey) : null)
    }
  })

  useEventListener(canvasRef, 'dragenter', (e: DragEvent) => {
    if (!hasComponentData(e) && !hasFileData(e)) return
    onActivate?.()
    e.preventDefault()
    isDraggingOver.value = true
  })

  useEventListener(canvasRef, 'dragleave', () => {
    isDraggingOver.value = false
    showSwapTarget(editor, null)
  })

  useEventListener(canvasRef, 'drop', (e: DragEvent) => {
    onActivate?.()
    e.preventDefault()
    isDraggingOver.value = false

    const canvas = canvasRef.value
    if (!canvas) return
    const point = dropPoint(e, canvas, editor)

    const componentId = e.dataTransfer?.getData(COMPONENT_MIME)
    // Forevector: an ⌥-drop on an instance swaps it, as Figma's does (`./swap.ts`).
    const swapped = componentId && e.altKey && swapDropTarget(editor, point.x, point.y, e.metaKey)
    showSwapTarget(editor, null)
    if (componentId && swapped) {
      editor.swapInstances([swapped.id], componentId)
      return
    }
    if (componentId) {
      const placement = componentDropPlacement(componentId, point.x, point.y, editor)
      if (!placement) return
      editor.createInstanceFromComponent(componentId, placement.x, placement.y, placement.parentId)
      editor.requestRender()
      return
    }

    const files = filterCanvasFiles(e.dataTransfer?.files ?? null)
    if (!files.length) return
    void editor.placeFiles(files, point.x, point.y).catch((error: unknown) => {
      console.error('Failed to place dropped files', error)
    })
  })

  return { isDraggingOver }
}

function hasFileData(e: DragEvent): boolean {
  return e.dataTransfer?.types.includes('Files') ?? false
}

/** The files the canvas places: pictures, SVG, and (Forevector) video clips as video fills. */
export function filterCanvasFiles(files: ArrayLike<File> | Iterable<File> | null): File[] {
  if (!files) return []
  return Array.from(files).filter(
    (file) => IMPORTABLE_RASTER_TYPES.has(file.type) || isSVGFile(file) || isVideoFile(file)
  )
}

export function extractImageFilesFromClipboard(e: ClipboardEvent): File[] {
  const files = e.clipboardData?.files
  return files ? Array.from(files).filter((file) => IMPORTABLE_RASTER_TYPES.has(file.type)) : []
}
