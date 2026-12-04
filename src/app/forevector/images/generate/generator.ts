/**
 * Forevector: what makes pictures for Generate image and for `generate_image`, whether the agent
 * is in the app or reaches it over MCP: the person's chosen service with their own key, and the
 * brand kit's imagery guidance in every prompt.
 */
import type {
  GeneratedImage,
  ImageGenerationRequest,
  ImageGenerator
} from '@open-pencil/core/tools'

import { system } from '@/app/forevector/canvas/brand/system'

import { brandAspect, brandImagePrompt } from './brand'
import { activeImageProvider } from './credentials'
import type { ImageProvider } from './types'

/** A picture from `provider`, its prompt and shape following the brand kit's imagery guidance. */
export async function generateWithBrand(
  provider: ImageProvider,
  apiKey: string,
  { prompt, aspect }: ImageGenerationRequest,
  signal?: AbortSignal
): Promise<GeneratedImage> {
  const imagery = system.value?.imagery
  const sent = brandImagePrompt(prompt, imagery, provider.maxPromptLength)
  const bytes = await provider.generate(sent, brandAspect(aspect, imagery), apiKey)
  signal?.throwIfAborted()
  return { bytes, prompt: sent, provider: provider.name }
}

export const appImageGenerator: ImageGenerator = {
  async generate(request, signal) {
    const { provider, apiKey } = await activeImageProvider()
    signal?.throwIfAborted()
    return generateWithBrand(provider, apiKey, request, signal)
  }
}
