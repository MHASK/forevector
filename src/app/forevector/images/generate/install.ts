import { setImageGenerator } from '@onnich/core/tools'

/**
 * Gives agents' `generate_image` the person's chosen image service and key. The
 * generator loads on the first call, so neither the editor nor the app's start waits on the
 * services, keys, and models it reads.
 */
export function installImageGeneration(): void {
  setImageGenerator({
    async generate(request, signal) {
      const { appImageGenerator } = await import('./generator')
      return appImageGenerator.generate(request, signal)
    }
  })
}
