/**
 * The GPU scene on the main canvas (Settings › General › Renderer). It draws the
 * scene canvas's frames on a canvas of its own laid over the scene canvas, shown while it draws,
 * and leaves a frame to the canvas renderer when it cannot draw it (`fallback.ts`). A page is
 * built when it is first shown, and kept for a warm switch back. Each frame takes the document's
 * changes since the last and applies them to the page's build (`page-versions.ts`).
 */
import { useIntervalFn } from '@vueuse/core'
import { onScopeDispose, shallowRef, watch, type Ref } from 'vue'

import type { Editor, EditorState } from '@onnich/core'
import {
  createOffscreenRenderer,
  setLayoutGuidesShown,
  type SkiaRenderer
} from '@onnich/core/canvas'
import { projectedNode } from '@onnich/core/geometry'
import {
  createGpuSceneRenderer,
  type EditResult,
  type FrameStats,
  type GpuSceneHost,
  type GpuSceneRenderer,
  type Mismatch,
  type ShowResult
} from '@onnich/gpu-renderer'
import type { ReplacedSceneFrame, SceneReplacement } from '@onnich/vue/canvas/surface'

import { classicReason } from './fallback'
import { PageVersions } from './page-versions'
import { effectiveRenderer, gpuBackendChoice, noteGpuStart } from './preference'

export interface GpuSceneStatus {
  backend: string | null
  drawing: boolean
  /** The page drawn last, and whether all of it in view is drawn as it will stay. */
  pageId: string | null
  covered: boolean
  /** Why the canvas renderer draws, when it does. */
  reason: string | null
  frame: FrameStats | null
  gpuMs: number | null
  lastShow: ShowResult | null
  /** The last edit applied, and the last that built the page again. */
  lastEdit: EditResult | null
  lastRebuild: EditResult | null
  /** In development, layers last found changed without an event the GPU scene follows. */
  missed: number
  memory: ReturnType<GpuSceneRenderer['memory']> | null
}

type Editable = Editor & { requestRepaint(): void }

/** In development, how often the page shown is checked against the document while idle. */
const VERIFY_EVERY_MS = 5000
const VERIFY_QUIET_MS = 1000

/** `solePane` says whether this canvas is the only one shown: the GPU scene draws no split view. */
export function useGpuScene(
  editor: Editable,
  canvasRef: Ref<HTMLCanvasElement | null>,
  solePane: () => boolean
) {
  const status = shallowRef<GpuSceneStatus>({
    backend: null,
    drawing: false,
    pageId: null,
    covered: false,
    reason: 'off',
    frame: null,
    gpuMs: null,
    lastShow: null,
    lastEdit: null,
    lastRebuild: null,
    missed: 0,
    memory: null
  })
  let gpu: GpuSceneRenderer | null = null
  let skia: SkiaRenderer | null = null
  let starting = false
  let failed = false
  let shownPageId: string | null = null
  let versions: PageVersions | null = null
  let rotation: { nodeId: string; angle: number } | null = null
  let lastStatusAt = 0
  const frame = {
    tiledSceneCovered: false,
    tiledScene: { visibleTileProgress: 0 },
    pending: false
  }

  const stopGraph = editor.onEditorEvent('graph:replaced', () => {
    versions?.dispose()
    versions = gpu ? new PageVersions(editor.graph) : null
    gpu?.dropPages()
    shownPageId = null
  })

  function setShown(shown: boolean) {
    const canvas = canvasRef.value
    if (canvas) canvas.style.visibility = shown ? 'visible' : 'hidden'
  }

  function release() {
    versions?.dispose()
    versions = null
    gpu?.dispose()
    gpu = null
    skia?.destroy()
    skia = null
    starting = false
    shownPageId = null
    setShown(false)
  }

  const stopPreference = watch(effectiveRenderer, (renderer) => {
    if (renderer === 'classic') {
      release()
      failed = false
    }
    editor.requestRepaint()
  })

  function start(ck: SkiaRenderer['ck']) {
    const canvas = canvasRef.value
    if (!canvas || starting) return
    starting = true
    const dpr = window.devicePixelRatio || 1
    void (async () => {
      const offscreen = await createOffscreenRenderer(ck)
      const created = await createGpuSceneRenderer(canvas, ck, {
        backend: gpuBackendChoice(),
        maxWidth: Math.ceil(window.screen.width * dpr),
        maxHeight: Math.ceil(window.screen.height * dpr)
      })
      if (!offscreen || !created) {
        offscreen?.destroy()
        created?.dispose()
        failed = true
        noteGpuStart(null)
        return
      }
      noteGpuStart(created.backend.name)
      skia = offscreen
      gpu = created
      versions = new PageVersions(editor.graph)
      gpu.onWork = () => editor.requestRepaint()
      editor.requestRepaint()
    })().catch((error: unknown) => {
      console.warn('[gpu-scene] did not start', error)
      failed = true
      noteGpuStart(null)
    })
  }

  function versionOf(view: EditorState, renderer: SkiaRenderer): string {
    const guides = view.showLayoutGuides !== false ? 1 : 0
    const changes = versions?.of(view.currentPageId) ?? '-'
    return `${changes}|${renderer.fontGeneration}|${guides}|${editor.graph.images.size}`
  }

  /** A rotation being previewed changes no layer: it counts as a change of the layers it turns. */
  function noteRotation(view: EditorState) {
    const now = view.rotationPreview ?? null
    if (now?.nodeId === rotation?.nodeId && now?.angle === rotation?.angle) return
    if (rotation) versions?.add(rotation.nodeId, ['rotation'])
    if (now) versions?.add(now.nodeId, ['rotation'])
    rotation = now ? { nodeId: now.nodeId, angle: now.angle } : null
  }

  /** Applies the document's changes since the last frame to the build of the page shown. */
  function applyEdits(view: EditorState, renderer: SkiaRenderer, host: GpuSceneHost) {
    if (!gpu || !versions) return
    const pageId = view.currentPageId
    noteRotation(view)
    const before = versionOf(view, renderer)
    const live = gpu
    const fields = versions.take(pageId, (id) => live.holdsOn(pageId, id))
    if (fields.size === 0 || !gpu.hasPage(pageId, before)) return
    const edit = gpu.editPage(host, pageId, versionOf(view, renderer), fields)
    status.value = {
      ...status.value,
      lastEdit: edit,
      lastRebuild: edit.done === 'rebuilt' ? edit : status.value.lastRebuild
    }
  }

  function whyNot(view: EditorState, renderer: SkiaRenderer): string | null {
    if (effectiveRenderer.value !== 'gpu') return 'off'
    if (!solePane()) {
      if (gpu) release()
      return 'split view'
    }
    if (failed) return 'unavailable'
    if (!gpu || !skia) {
      start(renderer.ck)
      return 'starting'
    }
    if (gpu.backend.lost()) {
      release()
      failed = true
      return 'device lost'
    }
    return classicReason(view, editor, renderer)
  }

  function report(reason: string | null, stats: FrameStats | null) {
    const now = performance.now()
    const covered = reason === null && frame.tiledSceneCovered
    const same = covered === status.value.covered && shownPageId === status.value.pageId
    if (now - lastStatusAt < 250 && same) return
    lastStatusAt = now
    const times = gpu?.backend.takeGpuTimes() ?? []
    status.value = {
      backend: gpu?.backend.name ?? null,
      drawing: reason === null,
      pageId: shownPageId,
      covered,
      reason,
      frame: stats,
      gpuMs: times.length > 0 ? (times.at(-1) ?? null) : status.value.gpuMs,
      lastShow: status.value.lastShow,
      lastEdit: status.value.lastEdit,
      lastRebuild: status.value.lastRebuild,
      missed: status.value.missed,
      memory: gpu?.memory() ?? null
    }
  }

  let mainRenderer: SkiaRenderer | null = null

  const replacement: SceneReplacement = {
    active(view, renderer) {
      mainRenderer = renderer
      const reason = whyNot(view, renderer)
      if (reason !== null) {
        setShown(false)
        if (status.value.reason !== reason) report(reason, null)
      }
      return reason === null
    },
    render(view, canvas): ReplacedSceneFrame {
      const renderer = mainRenderer
      if (!gpu || !skia || !renderer) return frame
      setLayoutGuidesShown(skia, view.showLayoutGuides !== false)
      skia.stickyPlaceholder = renderer.stickyPlaceholder
      skia.connectorLabelPlaceholder = renderer.connectorLabelPlaceholder
      const preview = view.rotationPreview
      const host: GpuSceneHost = {
        graph: editor.graph,
        skia,
        space: editor.graph.documentColorSpace,
        project: preview ? (node) => projectedNode(node, preview) : undefined
      }
      applyEdits(view, renderer, host)
      lastFrameAt = performance.now()
      const shown = gpu.showPage(host, view.currentPageId, versionOf(view, renderer))
      shownPageId = view.currentPageId
      if (shown.cold) status.value = { ...status.value, lastShow: shown }
      const color = view.pageColor
      const stats = gpu.frame({
        zoom: view.zoom,
        panX: view.panX,
        panY: view.panY,
        dpr: canvas.width / Math.max(1, canvas.clientWidth),
        width: canvas.width,
        height: canvas.height,
        pageColor: [color.r, color.g, color.b, 1]
      })
      setShown(true)
      frame.pending = stats?.pending ?? false
      frame.tiledSceneCovered = stats !== null && !stats.pending && stats.imagesWaiting === 0
      frame.tiledScene.visibleTileProgress = gpu.progress
      report(null, stats)
      return frame
    }
  }

  let lastFrameAt = 0
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('gpu-verify') !== '0')
    useIntervalFn(() => verifyShown(false), VERIFY_EVERY_MS)

  /**
   * In development, once frames pause: the page's build against the document. A layer that
   * differs changed without an event the GPU scene follows, and is reported. `now` checks even
   * while frames are drawn.
   */
  function verifyShown(now: boolean): Mismatch[] | null {
    const view = editor.state
    if (!gpu || !skia || !versions || versions.pending > 0 || view.rotationPreview) return null
    const quiet = performance.now() - lastFrameAt >= VERIFY_QUIET_MS
    if ((!now && !quiet) || shownPageId !== view.currentPageId) return null
    const host = { graph: editor.graph, skia, space: editor.graph.documentColorSpace }
    const missed = gpu.verifyShown(host) ?? []
    if (missed.length > 0)
      console.warn('[gpu-scene] layers changed without an event the GPU scene follows', missed)
    if (missed.length !== status.value.missed)
      status.value = { ...status.value, missed: missed.length }
    return missed
  }

  // The desktop app's test build (`build:native-test`) drives it too, as on Linux's WebKitGTK.
  const debug =
    import.meta.env.DEV || import.meta.env.MODE === 'native-test'
      ? {
          get renderer() {
            return gpu
          },
          get status() {
            return status.value
          },
          verify: () => verifyShown(true)
        }
      : null
  if (debug) Object.assign(window, { __fvGpuScene: debug })

  onScopeDispose(() => {
    stopGraph()
    stopPreference()
    release()
  })

  return { replacement, status }
}
