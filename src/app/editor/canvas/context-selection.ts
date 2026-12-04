import { shallowRef, type Ref } from 'vue'

import { hitTestGuides, type SkiaRenderer } from '@open-pencil/core/canvas'

import type { EditorStore } from '@/app/editor/active-store'
import { rememberContextPoint } from '@/app/forevector/editing/select-layer'

/** What a right-click on the canvas landed on, which picks the menu it opens. */
export type CanvasContextTarget = 'guide' | 'layer' | 'canvas'

export function createCanvasContextSelection(
  canvasRef: Ref<HTMLCanvasElement | null>,
  store: EditorStore,
  /** This pane's overlay canvas, which paints frame, section, and component names. */
  getOverlayRenderer: () => SkiaRenderer | null
) {
  const contextTarget = shallowRef<CanvasContextTarget>('canvas')

  function selectAtContextPoint(event: MouseEvent) {
    const canvas = canvasRef.value
    if (!canvas) return
    // Overlays such as comment pins handle their own right-click.
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('[data-canvas-overlay]')) return
    // Forevector: in comment mode a right-click changes no selection, layers' and guides' alike,
    // as the measured reference keeps it; the menu is the canvas's (forevector/comments).
    if (store.state.activeTool === 'COMMENT') {
      contextTarget.value = 'canvas'
      return
    }
    const rect = canvas.getBoundingClientRect()
    const sx = event.clientX - rect.left
    const sy = event.clientY - rect.top
    const guide = hitTestGuides(
      store.graph,
      store.state.currentPageId,
      {
        panX: store.state.panX,
        panY: store.state.panY,
        zoom: store.state.zoom,
        width: rect.width,
        height: rect.height
      },
      sx,
      sy
    )
    if (guide) {
      store.setSelectedGuide({ ownerId: guide.ownerId, guideId: guide.guideId })
      contextTarget.value = 'guide'
      return
    }
    // Forevector: the Comment tool returned above, so a right-click here is never in it.
    const { x: cx, y: cy } = store.screenToCanvas(sx, sy)
    // Forevector: the canvas menu's Select layer lists the layers under this point.
    rememberContextPoint(store, cx, cy)
    const hit = store.selectAtPoint(cx, cy, getOverlayRenderer())
    store.setSelectedGuide(null)
    contextTarget.value = hit ? 'layer' : 'canvas'
  }

  return { selectAtContextPoint, contextTarget }
}
