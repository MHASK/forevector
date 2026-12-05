import type { GpuBackend } from '#gpu-renderer/gpu/backend'
import { WebGL2Backend } from '#gpu-renderer/gpu/webgl2'
import { WebGPUBackend } from '#gpu-renderer/gpu/webgpu'
import { GpuSceneRenderer, planBudget, type RendererOptions } from '#gpu-renderer/render/renderer'
import type { BackendChoice } from '#gpu-renderer/support'

import type { CanvasKit } from '@onnich/canvaskit'

export type { GpuSceneHost } from '#gpu-renderer/render/pages'
export type { EditResult } from '#gpu-renderer/render/edits'
export type { FieldChanges } from '#gpu-renderer/scene/patch'
export type { Mismatch } from '#gpu-renderer/scene/verify'
export { ChangeCollector } from '#gpu-renderer/scene/changes'
export type {
  FrameStats,
  FrameView,
  RendererOptions,
  ShowResult
} from '#gpu-renderer/render/renderer'
export { GpuSceneRenderer } from '#gpu-renderer/render/renderer'

export { gpuSceneSupport } from '#gpu-renderer/support'
export type { BackendChoice, GpuSceneSupport } from '#gpu-renderer/support'

export interface CreateOptions extends Partial<RendererOptions> {
  backend?: BackendChoice
  /** The largest the canvas gets, in device pixels, for the swap chain's share of the budget. */
  maxWidth?: number
  maxHeight?: number
}

/**
 * Starts the GPU scene renderer on `canvas`: WebGPU where the browser has it, else WebGL2. Null
 * when neither starts, and the canvas renderer keeps drawing.
 */
export async function createGpuSceneRenderer(
  canvas: HTMLCanvasElement,
  ck: CanvasKit,
  options: CreateOptions = {}
): Promise<GpuSceneRenderer | null> {
  const { backend: choice = 'auto', maxWidth, maxHeight, ...rest } = options
  const budgetMB = rest.budgetMB ?? 512
  const plan = planBudget(budgetMB, maxWidth ?? canvas.width, maxHeight ?? canvas.height)
  let backend: GpuBackend | null = null
  if (choice !== 'webgl2') {
    try {
      backend = await WebGPUBackend.create(canvas, plan)
    } catch (error) {
      console.warn('[gpu-renderer] WebGPU did not start', error)
    }
  }
  if (!backend && choice !== 'webgpu') {
    try {
      backend = WebGL2Backend.create(canvas, plan)
    } catch (error) {
      console.warn('[gpu-renderer] WebGL2 did not start', error)
    }
  }
  if (!backend) return null
  return new GpuSceneRenderer(backend, plan, canvas, ck, rest)
}
