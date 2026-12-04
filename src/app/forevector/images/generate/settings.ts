/**
 * Forevector: Settings › Integrations › Image generation: the service pictures are made with,
 * Google's model, and the key. OpenAI and Google use the key their Models connection holds, which the page
 * points to; Recraft and fal.ai keep the one key vectorizing and Remove background use too.
 */
import { computed, ref, watch } from 'vue'

import { useVectorizeSettings } from '@/app/editor/vectorize/settings/use'
import { settingsErrorMessage } from '@/app/settings/credentials/errors'
import type { CredentialStatus } from '@/app/settings/credentials/types'

import { imageProviderKeyStatus } from './credentials'
import { chosenGoogleImageModel, chosenImageProviderID } from './preferences'
import { imageProviderDefinition } from './providers'
import type { GoogleImageModelID, ImageProviderID } from './types'

/** The Integrations page's editor for Image generation, beside its keyed services. */
export type ImageGenerationPage = 'image-generation'

type SharedKeyServices = Parameters<typeof useVectorizeSettings>[2]

export function useImageGenerationSettings(
  readStatus: (id: ImageProviderID) => Promise<CredentialStatus> = imageProviderKeyStatus,
  sharedServices?: SharedKeyServices
) {
  const startedWith = chosenImageProviderID.value
  const providerID = ref<ImageProviderID>(startedWith ?? 'openai')
  const startedWithModel = chosenGoogleImageModel.value
  const googleModel = ref<GoogleImageModelID>(startedWithModel)
  const provider = computed(() => imageProviderDefinition(providerID.value))
  const usesModelKey = computed(() => provider.value.keySource === 'models')
  const draft = ref('')
  const forget = ref(false)
  const saving = ref(false)
  const failure = ref('')
  const modelKey = ref<CredentialStatus>('missing')

  // The shared key field edits Recraft's or fal.ai's key; for OpenAI and Google it stays hidden.
  const keyedService = computed(() => (providerID.value === 'fal' ? 'fal' : 'recraft'))
  const sharedKey = useVectorizeSettings(draft, keyedService, sharedServices)

  watch(
    providerID,
    async (id) => {
      forget.value = false
      if (imageProviderDefinition(id).keySource !== 'models') return
      const status = await readStatus(id).catch(() => 'missing' as const)
      if (providerID.value === id) modelKey.value = status
    },
    { immediate: true }
  )

  const keyStatus = computed<CredentialStatus>(() => {
    if (usesModelKey.value) return modelKey.value
    return forget.value ? 'missing' : sharedKey.keyStatus.value
  })
  const keyPlaceholder = computed(() => sharedKey.provider.value?.keyPlaceholder ?? '')
  const error = computed(() => failure.value || sharedKey.error.value)
  const dirty = computed(
    () =>
      providerID.value !== (startedWith ?? 'openai') ||
      (providerID.value === 'google' && googleModel.value !== startedWithModel) ||
      (!usesModelKey.value && (draft.value.length > 0 || forget.value))
  )

  function forgetKey(): void {
    if (saving.value) return
    draft.value = ''
    forget.value = true
  }

  /** Saves the key for Recraft or fal.ai, if it changed, then the service; false if it failed. */
  async function save(): Promise<boolean> {
    if (saving.value) return false
    saving.value = true
    failure.value = ''
    try {
      if (!usesModelKey.value) {
        const clearing = forget.value && !draft.value.trim()
        const keySaved = await (clearing ? sharedKey.clearCredential() : sharedKey.saveCredential())
        if (!keySaved) return false
      }
      chosenImageProviderID.value = providerID.value
      if (providerID.value === 'google') chosenGoogleImageModel.value = googleModel.value
      return true
    } catch (cause) {
      failure.value = settingsErrorMessage(cause)
      return false
    } finally {
      saving.value = false
    }
  }

  return {
    providerID,
    provider,
    googleModel,
    usesModelKey,
    draft,
    keyStatus,
    keyPlaceholder,
    error,
    dirty,
    busy: saving,
    forgetKey,
    save
  }
}

/** What the Integrations page's Image generation row names: the service pictures are made with. */
export const imageGenerationRowLabel = computed(() =>
  chosenImageProviderID.value ? imageProviderDefinition(chosenImageProviderID.value).name : null
)
