/**
 * Forevector: Settings › Integrations › Remove background: who removes backgrounds, and the
 * fal or Recraft key, which is the one vectorization uses, so a service needs its key once.
 */
import { tryOnScopeDispose } from '@vueuse/core'
import { computed, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useVectorizeSettings } from '@/app/editor/vectorize/settings/use'
import { settingsErrorMessage } from '@/app/settings/credentials/errors'

import { deviceBackgroundAvailable } from './device'
import { backgroundProviderChoice } from './preferences'
import type { BackgroundProviderID, BackgroundServiceID } from './types'

/** The Integrations page's editor for Remove background, beside its keyed services. */
export type RemoveBackgroundPage = 'remove-background'

type VectorizeServices = Parameters<typeof useVectorizeSettings>[2]

export function useRemoveBackgroundSettings(
  deviceAvailable: () => Promise<boolean> = deviceBackgroundAvailable,
  services?: VectorizeServices
) {
  const key = ref('')
  const removeKey = ref(false)
  const busy = ref(false)
  const saveError = ref('')
  const onDevice = ref(false)
  const chosen = backgroundProviderChoice.value
  /** Who the form opened with, to tell an edit from the starting choice. */
  const opened = ref<BackgroundProviderID>(chosen === 'device' || !chosen ? 'fal' : chosen)
  const providerID = ref<BackgroundProviderID>(opened.value)
  // Until the person chooses, this Mac removes backgrounds where it can.
  void deviceAvailable().then((available) => {
    onDevice.value = available
    const start = available && (!chosen || chosen === 'device') ? 'device' : opened.value
    if (providerID.value === opened.value) providerID.value = start
    opened.value = start
    return undefined
  })
  /** The keyed service the key field edits; while this Mac is chosen, none is shown. */
  const service = computed<BackgroundServiceID>(() =>
    providerID.value === 'device' ? 'fal' : providerID.value
  )
  const vector = useVectorizeSettings(key, service, services)
  watch(
    providerID,
    () => {
      key.value = ''
      removeKey.value = false
    },
    { flush: 'sync' }
  )
  let disposed = false
  tryOnScopeDispose(() => {
    disposed = true
  })
  // Read through a call: the scope may end while a save waits.
  const isDisposed = () => disposed

  const keyStatus = computed(() => (removeKey.value ? 'missing' : vector.keyStatus.value))
  const error = computed(() => saveError.value || vector.error.value)
  const dirty = computed(
    () => key.value.length > 0 || removeKey.value || providerID.value !== opened.value
  )

  function clearCredential() {
    if (busy.value) return
    key.value = ''
    removeKey.value = true
  }

  async function save(): Promise<boolean> {
    if (busy.value || isDisposed()) return false
    busy.value = true
    saveError.value = ''
    try {
      if (providerID.value !== 'device') {
        const saved =
          removeKey.value && !key.value.trim()
            ? await vector.clearCredential()
            : await vector.saveCredential()
        if (!saved || isDisposed()) return false
      }
      backgroundProviderChoice.value = providerID.value
      return !isDisposed()
    } catch (cause) {
      if (!isDisposed()) saveError.value = settingsErrorMessage(cause)
      return false
    } finally {
      busy.value = false
    }
  }

  return {
    key,
    providerID,
    onDevice,
    provider: vector.provider,
    keyStatus,
    error,
    dirty,
    busy,
    clearCredential,
    save
  }
}

/** What the Integrations page's Remove background row names: who removes backgrounds now. */
export function useRemoveBackgroundRow(
  deviceAvailable: () => Promise<boolean> = deviceBackgroundAvailable
) {
  const media = useMessages('media')
  const onDevice = ref(false)
  void deviceAvailable().then((available) => {
    onDevice.value = available
    return undefined
  })
  return computed(() => {
    const shown = backgroundProviderChoice.value ?? (onDevice.value ? 'device' : 'fal')
    if (shown === 'device') return media.value.removeBackgroundThisMac
    return shown === 'fal' ? 'fal.ai' : 'Recraft'
  })
}
