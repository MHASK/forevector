<script setup lang="ts">
import { useIntersectionObserver } from '@vueuse/core'
import { shallowRef, useTemplateRef, watch } from 'vue'

import type { FrameImage } from '@/app/forevector/versions/engine/types'
import { useFrameRenders } from '@/app/forevector/versions/review/frames'
import type { ReviewComparison } from '@/app/forevector/versions/review/source'

import FramePixels from '../stage/FramePixels.vue'

/**
 * Forevector: a changed screen's small after-thumbnail (its before, for a deleted one), drawn only
 * once its row scrolls into view, from the same render cache the centre reads.
 */
const { comparison, frameId } = defineProps<{
  comparison: ReviewComparison | null
  frameId: string
}>()

const renders = useFrameRenders()
const box = useTemplateRef<HTMLElement>('box')
const seen = shallowRef(false)
const image = shallowRef<FrameImage | null>(null)

const { stop } = useIntersectionObserver(box, ([entry]) => {
  if (!entry?.isIntersecting) return
  seen.value = true
  stop()
})

let token = 0
watch(
  [seen, () => comparison, () => frameId],
  async ([visible, compared, id]) => {
    const mine = ++token
    image.value = null
    if (!visible || !compared) return
    const drawn = await renders.render(compared, id).catch(() => null)
    if (mine === token) image.value = drawn?.after ?? drawn?.before ?? null
  },
  { immediate: true }
)
</script>

<template>
  <span ref="box" class="grid size-full place-items-center">
    <FramePixels v-if="image" :image="image" />
  </span>
</template>
