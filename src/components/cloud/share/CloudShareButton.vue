<script setup lang="ts">
import { computed, onBeforeUnmount, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { cloudShareAnchor, cloudShareOpen } from '@/app/cloud/sharing/dialog'
import { cloudShareTarget } from '@/app/cloud/sharing/document'
import { useEditorStore } from '@/app/editor/active-store'
import { shareButton } from '@/components/collab-panel/ui'

/**
 * Opens the Cloud document's share popover, which `CloudShareHost` shows for the app. Forevector:
 * the popover hangs from this button, and a second press closes it.
 */
const store = useEditorStore()
const collaboration = useMessages('collaboration')
const target = computed(() => {
  const binding = store.getStorageBinding()
  return binding ? cloudShareTarget(binding) : null
})
const button = useTemplateRef<HTMLButtonElement>('button')
watch(button, (element) => {
  if (element) cloudShareAnchor.value = element
})
onBeforeUnmount(() => {
  if (cloudShareAnchor.value === button.value) cloudShareAnchor.value = null
})
</script>

<template>
  <button
    ref="button"
    data-test-id="cloud-share-button"
    :class="shareButton({ connection: 'idle' })"
    :disabled="!target"
    :aria-expanded="cloudShareOpen"
    @click="cloudShareOpen = !cloudShareOpen"
  >
    <icon-lucide-share-2 class="size-3.5" />
    {{ collaboration.share }}
  </button>
</template>
