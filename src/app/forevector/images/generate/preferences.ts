import { useLocalStorage } from '@vueuse/core'
import { computed } from 'vue'

import {
  DEFAULT_GOOGLE_IMAGE_MODEL,
  isGoogleImageModelID,
  isImageProviderID,
  type GoogleImageModelID,
  type ImageProviderID
} from './types'

/** The service picked in Settings or the dialog; empty until the person picks one. */
const stored = useLocalStorage<string>('forevector:image-generation:provider', '')

/**
 * The image service the person picked, or null while they have not: Generate image then uses the
 * first service with a key (`credentials.ts`).
 */
export const chosenImageProviderID = computed<ImageProviderID | null>({
  get: () => (isImageProviderID(stored.value) ? stored.value : null),
  set: (id) => {
    stored.value = id ?? ''
  }
})

const storedGoogleModel = useLocalStorage<string>('forevector:image-generation:google-model', '')

/** The model Google makes pictures with: Gemini 2.5 Flash Image until the person picks another. */
export const chosenGoogleImageModel = computed<GoogleImageModelID>({
  get: () =>
    isGoogleImageModelID(storedGoogleModel.value)
      ? storedGoogleModel.value
      : DEFAULT_GOOGLE_IMAGE_MODEL,
  set: (id) => {
    storedGoogleModel.value = id
  }
})
