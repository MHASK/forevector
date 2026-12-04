import type { ImageAspect } from '@open-pencil/core/tools'

export const IMAGE_PROVIDER_IDS = ['openai', 'google', 'recraft', 'fal'] as const

export type ImageProviderID = (typeof IMAGE_PROVIDER_IDS)[number]

export function isImageProviderID(value: string): value is ImageProviderID {
  return IMAGE_PROVIDER_IDS.some((id) => id === value)
}

/**
 * The models Google makes pictures with. Gemini 2.5 Flash Image answers more keys, so it is the
 * default; Imagen 4 needs a key on Google's paid tier.
 */
export const GOOGLE_IMAGE_MODELS = [
  { id: 'gemini-2.5-flash-image', name: 'Gemini 2.5 Flash Image', paidKey: false },
  { id: 'imagen-4.0-generate-001', name: 'Imagen 4', paidKey: true }
] as const

export type GoogleImageModelID = (typeof GOOGLE_IMAGE_MODELS)[number]['id']

export const DEFAULT_GOOGLE_IMAGE_MODEL: GoogleImageModelID = 'gemini-2.5-flash-image'

export function isGoogleImageModelID(value: string): value is GoogleImageModelID {
  return GOOGLE_IMAGE_MODELS.some((model) => model.id === value)
}

/**
 * Where a service's key is kept: the key a Models connection already holds (OpenAI, Google), or
 * the one Integrations keeps for the image services (Recraft, fal.ai), which vectorizing shares.
 */
export type ImageKeySource = 'models' | 'integrations'

export interface ImageProviderDefinition {
  id: ImageProviderID
  /** The service's name, as people know it. */
  name: string
  keySource: ImageKeySource
  keyURL: string
}

export interface ImageProvider extends ImageProviderDefinition {
  /** The longest prompt the service takes, in characters. */
  maxPromptLength: number
  /** The picture's bytes, made from `prompt` in about the shape `aspect` names. */
  generate(prompt: string, aspect: ImageAspect, apiKey: string): Promise<Uint8Array>
}

/** The service refused the key: the person should replace it. */
export class ImageGenerationAuthError extends Error {
  constructor(readonly provider: string) {
    super(`${provider} refused the API key`)
    this.name = 'ImageGenerationAuthError'
  }
}

/** There is no key for the chosen service, or no service with a key. */
export class ImageGenerationKeyMissingError extends Error {
  constructor(readonly provider: ImageProviderDefinition) {
    super(
      provider.keySource === 'models'
        ? `Add an API key for ${provider.name} in Settings › Models`
        : `Add a ${provider.name} API key in Settings › Integrations › Image generation`
    )
    this.name = 'ImageGenerationKeyMissingError'
  }
}

export class ImageGenerationTimeoutError extends Error {
  constructor(readonly provider: string) {
    super(`${provider} did not answer within two minutes`)
    this.name = 'ImageGenerationTimeoutError'
  }
}
