<script setup lang="ts">
import { useIntervalFn } from '@vueuse/core'
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'

import type { CommentImage } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { useActiveEditorStoreRef } from '@/app/editor/active-store'
import { commentImageBlob } from '@/app/forevector/comments/images'
import { comments } from '@/components/comments/ui'
import { AppDialogBody, AppDialogHeader, AppDialogRoot } from '@/components/ui/dialog'
import { useHeldContent } from '@/components/ui/overlay/held'

const { images } = defineProps<{ images: readonly CommentImage[] }>()

const messages = useMessages('comments')
const ui = comments()
const store = useActiveEditorStoreRef()
const urls = shallowRef(new Map<string, string>())
const viewing = shallowRef<CommentImage | null>(null)
const viewerUI = { overlay: ui.imageViewerOverlay(), content: ui.imageViewerContent() }
const shown = useHeldContent(viewing)
const missing = computed(() => images.some((image) => !urls.value.has(image.hash)))

const nameOf = (image: CommentImage, index: number) =>
  image.name?.trim() || messages.value.imageNumber({ number: index + 1 })
const shownName = computed(() => {
  const image = shown.value
  return image ? nameOf(image, images.indexOf(image)) : ''
})

function load() {
  const graph = store.value?.graph
  if (!graph) return
  let next: Map<string, string> | null = null
  for (const image of images) {
    if (urls.value.has(image.hash)) continue
    const blob = commentImageBlob(graph, image.hash)
    if (!blob) continue
    next ??= new Map(urls.value)
    next.set(image.hash, URL.createObjectURL(blob))
  }
  if (next) urls.value = next
}

const poll = useIntervalFn(load, 1000, { immediate: false })
watch([() => images, store], load, { immediate: true })
watch(missing, (waiting) => (waiting ? poll.resume() : poll.pause()), { immediate: true })

function setOpen(open: boolean) {
  if (!open) viewing.value = null
}

onBeforeUnmount(() => {
  for (const url of urls.value.values()) URL.revokeObjectURL(url)
})
</script>

<template>
  <div v-if="images.length > 0" data-slot="comment-images" :class="ui.messageImages()">
    <button
      v-for="(image, index) in images"
      :key="image.hash"
      type="button"
      :aria-label="messages.viewImage({ name: nameOf(image, index) })"
      :aria-busy="!urls.has(image.hash) || undefined"
      :style="{ aspectRatio: `${image.width} / ${image.height}` }"
      :class="ui.messageImage()"
      @click="viewing = image"
    >
      <img v-if="urls.has(image.hash)" :src="urls.get(image.hash)" alt="" :class="ui.image()" />
    </button>
  </div>

  <AppDialogRoot :open="viewing !== null" size="xl" :ui="viewerUI" @update:open="setOpen">
    <AppDialogHeader :heading="shownName" />
    <AppDialogBody :class="ui.imageViewer()">
      <img
        v-if="shown && urls.has(shown.hash)"
        :src="urls.get(shown.hash)"
        :alt="shownName"
        :class="ui.imageViewerPicture()"
      />
    </AppDialogBody>
  </AppDialogRoot>
</template>
