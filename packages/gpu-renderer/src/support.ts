/** Which GPU API the renderer starts on: the best there is, or only the one named (for tests). */
export type BackendChoice = 'auto' | 'webgpu' | 'webgl2'

/** What the GPU scene renderer can start on here; null for nothing. */
export type GpuSceneSupport = 'webgpu' | 'webgl2' | null

/**
 * Finds what the GPU scene renderer can start on in this browser or web view without starting it:
 * a WebGPU adapter, else a WebGL2 context. WebKitGTK (the Linux desktop app) has no WebGPU and
 * gets WebGL2. The renderer may still fail to start where this finds one, a device it cannot get
 * or a shader the driver rejects; `createGpuSceneRenderer` returns null then.
 */
export async function gpuSceneSupport(choice: BackendChoice = 'auto'): Promise<GpuSceneSupport> {
  if (choice !== 'webgl2' && (await hasWebGPU())) return 'webgpu'
  if (choice !== 'webgpu' && hasWebGL2()) return 'webgl2'
  return null
}

async function hasWebGPU(): Promise<boolean> {
  if (!('gpu' in navigator)) return false
  try {
    return (await navigator.gpu.requestAdapter()) !== null
  } catch {
    return false
  }
}

function hasWebGL2(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) return false
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return true
}
