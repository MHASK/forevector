<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'

import { worldRectToScreen, type ViewportTransform } from '@open-pencil/core/geometry'
import type { Rect } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { suggestionsIn } from '@/app/forevector/versions/agents/suggest/app'
import {
  canvasKitFrameRasterizer,
  createFrameRenderCache,
  renderFrameDiff
} from '@/app/forevector/versions/engine/render'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { suggestBarTheme } from '@/theme/forevector/versions/agents'
import { floatingSurface } from '@/theme/overlay'

import SuggestionList from './SuggestionList.vue'

/**
 * Forevector: a Suggest run's suggestions over the canvas of the document they are for: a bar,
 * "Claude is suggesting 4 changes in 2 frames", with Preview and the list to accept or reject
 * them. Preview draws each suggested frame in place as the agent left it, its changed regions
 * washed, without touching the document. Nothing here moves the person's view.
 */
const { view } = defineProps<{
  /** The pan and zoom the canvas was last drawn with. */
  view: ViewportTransform
}>()

const store = useEditorStore()
const t = useMessages('work/agent')
const ui = tv(suggestBarTheme)()

const session = computed(() => suggestionsIn(store)[0] ?? null)
const changes = computed(() => session.value?.changes.value ?? null)
const count = computed(() => changes.value?.pieces.length ?? 0)

const previewing = shallowRef(false)
interface Drawn {
  frameId: string
  url: string | null
  box: Rect
  regions: Rect[]
}
const drawn = shallowRef<Drawn[]>([])
const cache = createFrameRenderCache()
let drawing = 0

function release(list: Drawn[]) {
  for (const entry of list) if (entry.url) URL.revokeObjectURL(entry.url)
}

/** Draws the suggested frames as the agent left them, for the preview. */
async function draw() {
  const current = session.value
  const set = changes.value
  const rasterizer = canvasKitFrameRasterizer(store.renderer)
  const turn = ++drawing
  if (!previewing.value || !current || !set || !rasterizer) {
    release(drawn.value)
    drawn.value = []
    return
  }
  const out: Drawn[] = []
  for (const frame of set.frames) {
    const copy = current.copy.graph
    if (!copy.getNode(frame.id)) continue
    const rendered = await renderFrameDiff(
      rasterizer,
      { before: current.target.graph, after: copy, frameId: frame.id },
      { encode: 'png', cache }
    )
    if (turn !== drawing) return
    const after = rendered.after
    const origin = copy.getAbsoluteBounds(frame.id)
    if (!after) continue
    const bytes = after.bytes
    out.push({
      frameId: frame.id,
      url: bytes ? URL.createObjectURL(new Blob([bytes.slice()], { type: 'image/png' })) : null,
      box: { ...after.bounds, x: origin.x + after.bounds.x, y: origin.y + after.bounds.y },
      regions: rendered.regions.map((rect) => ({
        ...rect,
        x: origin.x + rect.x,
        y: origin.y + rect.y
      }))
    })
  }
  release(drawn.value)
  drawn.value = out
}

watch([previewing, changes], () => void draw())
onBeforeUnmount(() => release(drawn.value))

function screen(rect: Rect) {
  const box = worldRectToScreen(view, rect)
  return {
    left: `${box.x}px`,
    top: `${box.y}px`,
    width: `${box.width}px`,
    height: `${box.height}px`
  }
}
</script>

<template>
  <template v-if="session && count > 0">
    <template v-if="previewing">
      <div
        v-for="entry in drawn"
        :key="entry.frameId"
        :class="ui.preview()"
        :style="screen(entry.box)"
        data-test-id="suggestion-preview"
      >
        <img v-if="entry.url" :src="entry.url" alt="" :class="ui.picture()" />
      </div>
      <template v-for="entry in drawn" :key="`${entry.frameId}:wash`">
        <div
          v-for="(region, index) in entry.regions"
          :key="index"
          :class="[ui.preview(), ui.wash()]"
          :style="screen(region)"
        />
      </template>
    </template>

    <div :class="ui.bar()" data-test-id="suggestion-bar">
      <span :class="ui.text()">
        {{ t.isSuggesting({ agent: session.agent }) }}
        {{ t.suggestedChanges(count) }}
        {{ t.inFrames(changes?.frames.length ?? 0) }}
      </span>
      <AppButton
        size="xs"
        :variant="previewing ? 'solid' : 'ghost'"
        data-test-id="suggestion-preview-toggle"
        :aria-pressed="previewing"
        @click="previewing = !previewing"
      >
        <icon-lucide-eye />
        {{ t.previewSuggestions }}
      </AppButton>
      <AppPopoverRoot>
        <PopoverTrigger as-child>
          <AppButton size="xs" variant="ghost" data-test-id="suggestion-list-open">
            {{ t.suggestions }}
            <icon-lucide-chevron-down class="size-3 opacity-70" />
          </AppButton>
        </PopoverTrigger>
        <PopoverPortal>
          <PopoverContent :side-offset="6" align="center" :class="[floatingSurface, 'z-50']">
            <div :class="ui.list()">
              <SuggestionList :session="session" />
            </div>
          </PopoverContent>
        </PopoverPortal>
      </AppPopoverRoot>
    </div>
  </template>
</template>
