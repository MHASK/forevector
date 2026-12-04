<script setup lang="ts">
/**
 * One property's row on Motion mode's timeline, as Figma draws it: a diamond at each keyframe,
 * outlined, or filled once selected, and the line between two keyframes, which opens the easing
 * of the move it draws. A diamond drags along the row (Shift snaps it to the playhead), and a
 * double click moves the playhead to it.
 */
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'

import type { Easing } from '@open-pencil/scene-graph'
import type { Keyframe, KeyframeTrack } from '@open-pencil/scene-graph/motion'

import { sameMoment } from '@/app/forevector/motion/keyframes'
import { motionMessages as t } from '@/app/forevector/motion/messages'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import EasingEditor from '@/components/variables/easing/EasingEditor.vue'

const { track, scale, inset, playhead, selectedTimes, label } = defineProps<{
  track: KeyframeTrack | undefined
  /** Pixels a second takes on the row. */
  scale: number
  /** Pixels before the start of the timeline. */
  inset: number
  /** The playhead, in seconds. */
  playhead: number
  /** The moments of the row's selected keyframes. */
  selectedTimes: readonly number[]
  /** The property's name, for the diamonds' and lines' accessible names. */
  label: string
}>()

const emit = defineEmits<{
  select: [time: number, additive: boolean]
  move: [from: number, to: number]
  seek: [time: number]
  ease: [time: number, easing: Easing]
}>()

const popover = usePopoverUI({ content: 'p-0' })
/** Within this many pixels of the playhead, a Shift drag lands on it. */
const SNAP_PIXELS = 8
/** A press that moves less than this is a click. */
const DRAG_THRESHOLD = 2

const keyframes = computed(() => track?.keyframes ?? [])
const drag = ref<{ from: number; to: number; startX: number; moved: boolean } | null>(null)
const easingOpen = ref<number | null>(null)

function timeOf(keyframe: Keyframe): number {
  return drag.value && sameMoment(drag.value.from, keyframe.time) ? drag.value.to : keyframe.time
}

function x(time: number): number {
  return inset + time * scale
}

function isSelected(time: number): boolean {
  return selectedTimes.some((selected) => sameMoment(selected, time))
}

/** Each pair of neighbouring keyframes; the later one's easing shapes the move between them. */
const segments = computed(() =>
  keyframes.value.flatMap((to, index) => {
    const from = keyframes.value[index - 1]
    return from ? [{ from, to }] : []
  })
)

function press(event: PointerEvent, keyframe: Keyframe) {
  if (event.button !== 0) return
  event.stopPropagation()
  emit('select', keyframe.time, event.shiftKey)
  if (event.currentTarget instanceof Element) event.currentTarget.setPointerCapture(event.pointerId)
  drag.value = { from: keyframe.time, to: keyframe.time, startX: event.clientX, moved: false }
}

function dragTo(event: PointerEvent) {
  const current = drag.value
  if (!current) return
  const dx = event.clientX - current.startX
  if (Math.abs(dx) >= DRAG_THRESHOLD) current.moved = true
  if (!current.moved) return
  // Whole milliseconds, the unit the timeline shows.
  const to = Math.max(0, Math.round((current.from + dx / scale) * 1000) / 1000)
  current.to = event.shiftKey && Math.abs(to - playhead) * scale <= SNAP_PIXELS ? playhead : to
}

function release() {
  const current = drag.value
  drag.value = null
  if (current?.moved) emit('move', current.from, current.to)
}
</script>

<template>
  <div class="relative h-full">
    <AppPopoverRoot
      v-for="segment in segments"
      :key="`${segment.from.time}-${segment.to.time}`"
      :open="easingOpen === segment.to.time"
      @update:open="(open: boolean) => (easingOpen = open ? segment.to.time : null)"
    >
      <PopoverTrigger
        class="group absolute top-1/2 flex h-3 -translate-y-1/2 cursor-pointer items-center"
        :style="{
          left: `${x(timeOf(segment.from))}px`,
          width: `${Math.max(0, x(timeOf(segment.to)) - x(timeOf(segment.from)))}px`
        }"
        :aria-label="`${label}: ${t.easing}`"
        data-test-id="motion-segment"
      >
        <span class="h-px w-full bg-accent group-hover:h-0.5" />
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent :class="popover.content" side="top" align="center" :side-offset="8">
          <EasingEditor
            :easing="segment.to.easing"
            @update="emit('ease', segment.to.time, $event)"
            @close="easingOpen = null"
          />
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
    <button
      v-for="keyframe in keyframes"
      :key="keyframe.time"
      type="button"
      class="absolute top-1/2 flex size-4 -translate-x-1/2 -translate-y-1/2 cursor-default items-center justify-center"
      :style="{ left: `${x(timeOf(keyframe))}px` }"
      :aria-label="`${label}: ${t.keyframe} ${Math.round(keyframe.time * 1000)}ms`"
      :aria-pressed="isSelected(keyframe.time)"
      data-test-id="motion-keyframe"
      @pointerdown="press($event, keyframe)"
      @pointermove="dragTo"
      @pointerup="release"
      @pointercancel="drag = null"
      @dblclick="emit('seek', keyframe.time)"
    >
      <span
        class="size-2 rotate-45 border border-accent"
        :class="isSelected(keyframe.time) ? 'bg-accent' : 'bg-canvas'"
      />
    </button>
  </div>
</template>
