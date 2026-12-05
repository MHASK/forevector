/**
 * Settings › General › Renderer, kept on this device. Classic is the canvas renderer;
 * GPU (beta) draws the scene with the GPU scene renderer (`packages/gpu-renderer`) where it can;
 * Auto picks for the device, Classic until the GPU scene is the default. `?renderer=gpu` or
 * `?renderer=classic` in the address overrides it for a session, for tests and measuring.
 * Where the device has neither WebGPU nor WebGL2, or the renderer did not start, GPU is not
 * offered and the canvas stays Classic, whatever was picked.
 */
import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'
import { computed, readonly, ref } from 'vue'

import { gpuSceneSupport, type BackendChoice } from '@onnich/gpu-renderer'

import { IS_BROWSER } from '@/constants'

const rendererPreferenceSchema = v.picklist(['auto', 'gpu', 'classic'])

export type RendererPreference = v.InferOutput<typeof rendererPreferenceSchema>

/** What Auto picks. */
const AUTO_RENDERER: 'gpu' | 'classic' = 'classic'

const STORAGE_KEY = 'forevector:renderer:v1'

const stored = IS_BROWSER
  ? useLocalStorage<string>(STORAGE_KEY, 'auto', { writeDefaults: false })
  : ref('auto')

function fromAddress(): 'gpu' | 'classic' | null {
  if (!IS_BROWSER) return null
  const value = new URLSearchParams(window.location.search).get('renderer')
  return value === 'gpu' || value === 'classic' ? value : null
}

const addressOverride = fromAddress()

/** The renderer picked in Settings. */
export const rendererPreference = computed<RendererPreference>({
  get: () => {
    const parsed = v.safeParse(rendererPreferenceSchema, stored.value)
    return parsed.success ? parsed.output : 'auto'
  },
  set: (value) => {
    stored.value = value
  }
})

/**
 * What the GPU scene renderer has here: `unknown` until looked for (`probeGpuSupport`) or tried,
 * then the API it starts on, or `none`.
 */
export type GpuSupport = 'unknown' | 'webgpu' | 'webgl2' | 'none'

const support = ref<GpuSupport>('unknown')

export const gpuSupport = readonly(support)

/** `?gpu-backend=webgpu|webgl2` makes the GPU scene start on that API only, for tests. */
export function gpuBackendChoice(): BackendChoice {
  if (!IS_BROWSER) return 'auto'
  const value = new URLSearchParams(window.location.search).get('gpu-backend')
  return value === 'webgpu' || value === 'webgl2' ? value : 'auto'
}

let probe: Promise<void> | null = null

async function lookForGpu(): Promise<GpuSupport> {
  try {
    return (await gpuSceneSupport(gpuBackendChoice())) ?? 'none'
  } catch {
    return 'none'
  }
}

async function settleSupport(): Promise<void> {
  const found = await lookForGpu()
  if (support.value === 'unknown') support.value = found
}

/** Looks for what the GPU scene renderer can start on, once, without starting it. */
export function probeGpuSupport(): Promise<void> {
  probe ??= settleSupport()
  return probe
}

/** The GPU scene renderer started on `api`, or did not start at all (null). */
export function noteGpuStart(api: 'webgpu' | 'webgl2' | null): void {
  support.value = api ?? 'none'
}

/** The renderer the canvas uses: the address's, else the one picked, Auto resolved. */
export function resolveRenderer(
  override: 'gpu' | 'classic' | null,
  picked: RendererPreference,
  has: GpuSupport
): 'gpu' | 'classic' {
  const wanted = override ?? (picked === 'auto' ? AUTO_RENDERER : picked)
  return wanted === 'gpu' && has === 'none' ? 'classic' : wanted
}

export const effectiveRenderer = computed<'gpu' | 'classic'>(() =>
  resolveRenderer(addressOverride, rendererPreference.value, support.value)
)
