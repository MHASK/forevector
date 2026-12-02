<script setup lang="ts">
/**
 * One state drawn live. The artboard's page loads in a frame at its own size (or a width asked
 * for), with the variables' modes switched on its root the way the built CSS reads them
 * (`data-semantic="dark"`). Given a selector, only that element shows: the frame is cropped to
 * its box, measured again whenever the width or modes change. It shows at the zoom given, or
 * shrinks to fit the space where none is. It runs no scripts, like the canvas. It reports the
 * element it shows (the page's body for a whole artboard), for the panels that read it.
 */
import { useElementSize, useResizeObserver } from '@vueuse/core'
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import { kebab } from '@/app/forevector/canvas/brand/token/css'
import { BUILD_CSS } from '@/app/forevector/canvas/brand/token/store'
import { boardDocument, projectBaseURL } from '@/app/forevector/canvas/project'
import { boardVersions, project } from '@/app/forevector/canvas/state'

const {
  board,
  selector = null,
  width = 0,
  modes = {},
  outline = false,
  zoom = null
} = defineProps<{
  board: string
  /** The component's element in the artboard; null shows the whole artboard. */
  selector?: string | null
  /** A width to lay the page out at; 0 keeps the artboard's own. */
  width?: number
  modes?: Record<string, string>
  outline?: boolean
  /** A fixed zoom; null shrinks the story to fit the space. */
  zoom?: number | null
}>()
const emit = defineEmits<{ found: [element: Element | null] }>()

const root = useTemplateRef<HTMLElement>('root')
const frame = useTemplateRef<HTMLIFrameElement>('frame')
const { width: room } = useElementSize(root)

const spec = computed(() => project.value?.manifest.boards[board])
const page = computed(() => ({ w: width || spec.value?.w || 800, h: spec.value?.h || 600 }))

interface Box {
  x: number
  y: number
  w: number
  h: number
}
const box = shallowRef<Box | null>(null)
const missing = shallowRef(false)
const shown = computed<Box>(() => box.value ?? { x: 0, y: 0, ...page.value })
const scale = computed(() => {
  if (zoom !== null) return zoom
  return room.value > 0 ? Math.min(1, room.value / shown.value.w) : 1
})

const OUTLINE_CSS = '*{outline:1px solid rgba(12,140,233,.55)!important;outline-offset:-1px}'

const srcdoc = shallowRef('')
function render() {
  const current = project.value
  const file = current?.files.get(board)
  if (!file || !current) {
    srcdoc.value = ''
    return
  }
  const doc = boardDocument(file.source, projectBaseURL(current))
  // The variables first, so the artboard's own styles still win where they set the same thing.
  srcdoc.value = doc.replace('<head>', `<head><link rel="stylesheet" href="${BUILD_CSS}">`)
}
watch(() => [board, boardVersions.value.get(board) ?? 0], render, { immediate: true })

function measure() {
  const doc = frame.value?.contentDocument
  if (!doc || !selector) {
    box.value = null
    missing.value = false
    emit('found', doc?.body ?? null)
    return
  }
  const element = doc.querySelector(selector)
  emit('found', element)
  if (!element) {
    box.value = null
    missing.value = true
    return
  }
  const rect = element.getBoundingClientRect()
  missing.value = false
  box.value = {
    x: rect.left,
    y: rect.top,
    w: Math.max(1, Math.ceil(rect.width)),
    h: Math.max(1, Math.ceil(rect.height))
  }
}

function decorate() {
  const doc = frame.value?.contentDocument
  if (!doc) return
  const html = doc.documentElement
  // Names first: removing attributes while walking the live list skips some.
  const names = Array.from(html.attributes, (attribute) => attribute.name)
  for (const name of names) {
    if (name.startsWith('data-')) html.removeAttribute(name)
  }
  for (const [collection, mode] of Object.entries(modes)) {
    html.setAttribute(`data-${kebab(collection)}`, kebab(mode))
  }
  let style = doc.querySelector<HTMLStyleElement>('style[data-fv-outline]')
  if (outline && !style) {
    style = doc.createElement('style')
    style.dataset.fvOutline = ''
    style.textContent = OUTLINE_CSS
    doc.head.append(style)
  } else if (!outline) style?.remove()
  body.value = doc.body
  measure()
  void doc.fonts.ready.then(measure)
}
watch(() => [JSON.stringify(modes), outline, selector], decorate)
watch(
  () => width,
  async () => {
    await nextTick()
    measure()
  }
)
// Pictures that arrive late move things: measure again when the page's size settles.
const body = shallowRef<HTMLElement | null>(null)
useResizeObserver(body, measure)
</script>

<template>
  <div ref="root" :class="zoom === null ? 'w-full min-w-0' : 'w-max'">
    <p v-if="missing" class="py-6 text-center text-[0.8125rem] text-[#95999D]">
      The marked element isn’t in this artboard any more.
    </p>
    <div
      v-show="!missing"
      class="relative mx-auto overflow-hidden"
      :style="{ width: `${shown.w * scale}px`, height: `${shown.h * scale}px` }"
    >
      <iframe
        v-if="srcdoc"
        ref="frame"
        :srcdoc="srcdoc"
        sandbox="allow-same-origin"
        :aria-label="spec?.title ?? board"
        class="absolute block origin-top-left border-0 bg-white"
        :style="{
          left: `${-shown.x * scale}px`,
          top: `${-shown.y * scale}px`,
          width: `${page.w}px`,
          height: `${page.h}px`,
          transform: `scale(${scale})`
        }"
        @load="decorate"
      />
    </div>
  </div>
</template>
