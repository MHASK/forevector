import { useLocalStorage } from '@vueuse/core'
import { computed } from 'vue'

import { deviceBackgroundAvailable } from './device'
import { isBackgroundProviderID, type BackgroundProviderID } from './types'

const storedProvider = useLocalStorage<string>('forevector:remove-background:provider', '')

/** The provider the person chose in Settings, or null while they have not chosen one. */
export const backgroundProviderChoice = computed<BackgroundProviderID | null>({
  get: () => (isBackgroundProviderID(storedProvider.value) ? storedProvider.value : null),
  set: (providerID) => {
    storedProvider.value = providerID ?? ''
  }
})

/**
 * Who removes a background: the provider chosen, or else this Mac where it can, so nothing leaves
 * the device unless the person picks a service, and fal.ai elsewhere.
 */
export async function resolveBackgroundProvider(
  chosen: BackgroundProviderID | null = backgroundProviderChoice.value,
  deviceAvailable: () => Promise<boolean> = deviceBackgroundAvailable
): Promise<BackgroundProviderID> {
  if (chosen) return chosen
  return (await deviceAvailable()) ? 'device' : 'fal'
}
