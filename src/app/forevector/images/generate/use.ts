/**
 * Forevector: what the Generate image dialog shows and does: the prompt, the service and whether
 * it has a key, the picture's shape with the brand kit's ratios first, and the generation itself,
 * which a Cancel or a closed dialog stops waiting for.
 */
import { computed, ref, shallowRef, watch } from 'vue'

import { IMAGE_ASPECTS, nearestImageAspect, type ImageAspect } from '@open-pencil/core/tools'
import { useMessages } from '@open-pencil/vue/i18n'

import type { EditorStore } from '@/app/editor/active-store'
import { system } from '@/app/forevector/canvas/brand/system'
import type { CredentialStatus } from '@/app/settings/credentials/types'

import { generateImageOnCanvas } from './action'
import { brandImageAspects, hasImageryGuidance } from './brand'
import { imageProviderKeyStatus } from './credentials'
import { imageGenerationDialog } from './dialog'
import { chosenImageProviderID } from './preferences'
import { IMAGE_PROVIDER_DEFINITIONS, imageProviderDefinition } from './providers'
import { IMAGE_PROVIDER_IDS, type ImageProviderID } from './types'

export function useImageGenerationDialog(store: EditorStore) {
  const media = useMessages('media')
  const dialog = imageGenerationDialog(store)
  const prompt = ref('')
  const aspect = ref<ImageAspect>('1:1')
  const providerID = ref<ImageProviderID>(chosenImageProviderID.value ?? 'openai')
  const keys = shallowRef<Partial<Record<ImageProviderID, CredentialStatus>>>({})
  let running: AbortController | null = null

  const open = computed({
    get: () => dialog.open,
    set: (value: boolean) => {
      if (!value) running?.abort()
      dialog.open = value
    }
  })
  const busy = computed(() => dialog.busy)
  const target = computed(() => {
    const id = dialog.placement.targetId
    return id ? (store.graph.getNode(id) ?? null) : null
  })
  const brandAspects = computed(() => brandImageAspects(system.value?.imagery))
  const followsBrand = computed(() => hasImageryGuidance(system.value?.imagery))
  const provider = computed(() => imageProviderDefinition(providerID.value))
  const keyMissing = computed(() => keys.value[providerID.value] === 'missing')

  const providerOptions = IMAGE_PROVIDER_DEFINITIONS.map(({ id, name }) => ({
    value: id,
    label: name
  }))
  const aspectGroups = computed(() => {
    const rest = IMAGE_ASPECTS.filter((item) => !brandAspects.value.includes(item))
    const options = (items: readonly ImageAspect[]) =>
      items.map((item) => ({ value: item, label: item }))
    return brandAspects.value.length === 0
      ? [{ options: options(rest) }]
      : [
          { label: media.value.imageGenerationBrandRatios, options: options(brandAspects.value) },
          { options: options(rest) }
        ]
  })

  /** Reads which services have keys; until one is chosen, the first with a key is shown. */
  async function readKeys(): Promise<void> {
    const statuses = await Promise.all(
      IMAGE_PROVIDER_IDS.map(async (id) => [id, await imageProviderKeyStatus(id)] as const)
    )
    keys.value = Object.fromEntries(statuses)
    const ready = statuses.find(([, status]) => status === 'configured')
    if (!chosenImageProviderID.value && ready) providerID.value = ready[0]
  }

  function chooseProvider(id: ImageProviderID): void {
    providerID.value = id
    chosenImageProviderID.value = id
  }

  watch(
    () => dialog.open,
    (value) => {
      if (!value) return
      // The service chosen since the dialog last opened, in Settings or here.
      if (chosenImageProviderID.value) providerID.value = chosenImageProviderID.value
      const node = target.value
      aspect.value = node
        ? nearestImageAspect(node.width, node.height)
        : (brandAspects.value[0] ?? '1:1')
      void readKeys()
    },
    { immediate: true }
  )

  async function generate(): Promise<void> {
    const text = prompt.value.trim()
    if (!text || dialog.busy) return
    running = new AbortController()
    const done = await generateImageOnCanvas(store, text, aspect.value, running.signal)
    running = null
    if (!done) return
    prompt.value = ''
    dialog.open = false
  }

  return {
    open,
    busy,
    prompt,
    aspect,
    providerID,
    provider,
    providerOptions,
    aspectGroups,
    keyMissing,
    followsBrand,
    target,
    chooseProvider,
    generate
  }
}
