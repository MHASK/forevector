/**
 * Forevector: Remove background on an image layer, on this Mac (Apple Vision) or through the
 * person's own fal or Recraft key. The canvas menu reaches it through `canRemoveImageBackground`
 * and `removeImageBackground`.
 */
export { canRemoveImageBackground, removeImageBackground } from './action'
export { deviceBackgroundAvailable } from './device'
export { backgroundProviderChoice, resolveBackgroundProvider } from './preferences'
export { BACKGROUND_PROVIDER_IDS, type BackgroundProviderID } from './types'
