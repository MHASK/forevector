/**
 * Forevector: who removes a background. `device` is this Mac, through Apple's Vision framework in
 * the desktop app; `fal` and `recraft` take the person's own key, the same one vectorization uses.
 */
export const BACKGROUND_PROVIDER_IDS = ['device', 'fal', 'recraft'] as const

export type BackgroundProviderID = (typeof BACKGROUND_PROVIDER_IDS)[number]

/** The services that take a key; they share it with vectorization. */
export type BackgroundServiceID = Exclude<BackgroundProviderID, 'device'>

export function isBackgroundProviderID(value: string): value is BackgroundProviderID {
  return BACKGROUND_PROVIDER_IDS.some((id) => id === value)
}

export interface BackgroundService {
  id: BackgroundServiceID
  name: string
  /** The image with its background removed, as PNG bytes. */
  removeBackground(image: Uint8Array, apiKey: string): Promise<Uint8Array>
}

export class BackgroundAuthError extends Error {
  constructor(providerName: string) {
    super(`${providerName} API key was rejected`)
    this.name = 'BackgroundAuthError'
  }
}

export class BackgroundTimeoutError extends Error {
  constructor() {
    super('Background removal timed out')
    this.name = 'BackgroundTimeoutError'
  }
}

/** The image holds nothing a model sees as its subject, so nothing is kept. */
export class BackgroundNoSubjectError extends Error {
  constructor() {
    super('No subject was found in this image')
    this.name = 'BackgroundNoSubjectError'
  }
}

/** This device cannot remove backgrounds itself: not the desktop app, or macOS before 14. */
export class BackgroundUnavailableError extends Error {
  constructor() {
    super('This device cannot remove backgrounds')
    this.name = 'BackgroundUnavailableError'
  }
}
