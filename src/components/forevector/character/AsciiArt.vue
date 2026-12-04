<script setup lang="ts">
import {
  useDevicePixelRatio,
  useDocumentVisibility,
  useElementVisibility,
  useRafFn,
  useResizeObserver
} from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, onMounted, shallowRef, useTemplateRef, watch, type StyleValue } from 'vue'

import type { Frame, Grid } from '@/app/forevector/character/ascii'
import {
  canvasColor,
  layout,
  MONO_FONT,
  paintGrid,
  type Layout,
  type Palette
} from '@/app/forevector/character/paint'
import { animationsEnabled } from '@/app/shell/motion'
import { asciiTheme } from '@/theme/forevector/character'

/**
 * Forevector: a picture drawn in characters on one canvas, playing while on screen. The grid is as
 * fine as its box allows: type `size` pixels tall, columns enough to fill the width (at most
 * `columns`), rows from the picture's shape (`aspect`, else the frame's own). Labels are set at
 * `labelSize`. Under reduced motion, or with animations off, it holds the frame at `still`
 * seconds. `epoch`, a `performance.now()` time, sets where its clock starts, so a frame can place
 * real events on it; without it the clock starts on first play.
 */
const {
  frame,
  aspect,
  columns,
  minColumns,
  height,
  fps = 24,
  still = 0,
  size = 8,
  labelSize = 11,
  epoch
} = defineProps<{
  frame: Frame
  aspect?: number
  columns?: number
  minColumns?: number
  height?: number
  fps?: number
  still?: number
  size?: number
  labelSize?: number
  epoch?: number
}>()

const ui = tv(asciiTheme)()
const root = useTemplateRef<HTMLElement>('root')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const accentProbe = useTemplateRef<HTMLElement>('accent')
const surfaceProbe = useTemplateRef<HTMLElement>('surface')
const onScreen = useElementVisibility(root)
const visibility = useDocumentVisibility()
const { pixelRatio } = useDevicePixelRatio()
const playing = computed(
  () => animationsEnabled.value && onScreen.value && visibility.value === 'visible'
)

const width = shallowRef(0)
let measured = 0
useResizeObserver(root, (entries) => {
  const next = entries[0]?.contentRect.width ?? 0
  if (next === measured) return
  measured = next
  // Applied next frame: sizing the canvas resizes this box, which must not happen while the
  // observer is still delivering.
  requestAnimationFrame(() => {
    width.value = measured
  })
})
const shape = computed(() => aspect ?? frame.aspect ?? 2.5)
const look = computed<Layout | null>(() =>
  width.value > 0
    ? layout(width.value, {
        aspect: shape.value,
        fontPx: size,
        labelPx: labelSize,
        maxColumns: columns,
        minColumns,
        height
      })
    : null
)

let context: CanvasRenderingContext2D | null = null
/** The colours read last, and what they were read as, so a frame converts nothing new. */
const read = { muted: '', accent: '', surface: '' }
const palette: Palette = { muted: '#888', accent: '#888', surface: '#ccc' }
/** A colour changed since the last paint, so even the same grid paints again. */
let changed = true

function readPalette(): Palette {
  const sources = { muted: root.value, accent: accentProbe.value, surface: surfaceProbe.value }
  for (const key of ['muted', 'accent', 'surface'] as const) {
    const element = sources[key]
    if (!element) continue
    const css = getComputedStyle(element).color
    if (css !== read[key]) {
      read[key] = css
      palette[key] = canvasColor(css)
      changed = true
    }
  }
  return palette
}

/** Seconds on the picture's clock that were drawn last, and the grid painted then. */
let shown = still
let painted: Grid | null = null

/** Draws the frame at `t`; a looping picture's remembered frame that is already up is skipped. */
function draw(t: number, force = false): void {
  const box = look.value
  if (!box || !context) return
  shown = t
  const grid = frame(t, box.size)
  const colors = readPalette()
  if (grid === painted && !force && !changed) return
  painted = grid
  changed = false
  paintGrid(context, grid, box, colors)
}

watch(
  [look, pixelRatio, canvas],
  ([box, ratio, element]) => {
    if (!box || !element) return
    element.width = Math.round(box.width * ratio)
    element.height = Math.round(box.height * ratio)
    context = element.getContext('2d')
    context?.setTransform(ratio, 0, 0, ratio, 0, 0)
    draw(animationsEnabled.value ? shown : still, true)
  },
  { flush: 'post' }
)

let start: number | null = null
let last = -Infinity

const { pause, resume } = useRafFn(
  ({ timestamp }) => {
    if (timestamp - last < 1000 / fps - 2) return
    start ??= epoch ?? timestamp
    last = timestamp
    draw((timestamp - start) / 1000)
  },
  { immediate: false }
)

watch(
  playing,
  (now) => {
    if (now) {
      resume()
      return
    }
    pause()
    if (!animationsEnabled.value) draw(still, true)
  },
  { immediate: true }
)

// A new picture (people arriving, a step changing) draws at once, even when paused.
watch(
  () => frame,
  () => draw(animationsEnabled.value ? shown : still, true)
)

onMounted(() => {
  // Characters drawn before the mono face loads would be in a fallback; draw again once it has.
  void document.fonts
    .load(`400 16px ${MONO_FONT}`)
    .then(() => draw(animationsEnabled.value ? shown : still, true))
})

const canvasStyle = computed<StyleValue>(() =>
  look.value ? { width: `${look.value.width}px`, height: `${look.value.height}px` } : {}
)
// Until its width is known, the box keeps the picture's shape so nothing below it jumps.
const rootStyle = computed<StyleValue>(() =>
  look.value ? {} : { aspectRatio: String(shape.value) }
)
</script>

<template>
  <div ref="root" :class="ui.root()" :style="rootStyle" aria-hidden="true">
    <canvas ref="canvas" :class="ui.canvas()" :style="canvasStyle" />
    <span ref="accent" :class="ui.accent()" />
    <span ref="surface" :class="ui.surface()" />
  </div>
</template>
