<script setup lang="ts">
/**
 * Motion mode's timeline, docked under the canvas as in Figma UI3. Its top row holds Play, the
 * playhead's time, and the timeline settings (duration and loop), then the ruler. Under it, a row
 * for each layer of the selected top-level frame that animates or is selected, and a row for each
 * of its properties: the value at the playhead, the keyframe button, and the keyframes.
 *
 * It is drawn as an Aura work pane on the ground colour, its top row the pane's tool strip
 * (aura-shell `components/ui/pane-tools.css`, `.ui-pane-tools`): 32px over a 1px line, 6 in, its
 * controls 2 apart. The ruler's times are figures in Aura's mono at 11px in the muted colour
 * (`.ui-outline-row > small`).
 */
import { groupBy } from 'es-toolkit'
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'

import type { Easing } from '@open-pencil/scene-graph'
import type { KeyframeValue } from '@open-pencil/scene-graph/motion'
import { vTestId } from '@open-pencil/vue/testing'

import { useEditorStore } from '@/app/editor/active-store'
import {
  deleteKeyframes,
  moveKeyframe,
  setKeyframe,
  setKeyframeEasing,
  setTimeline,
  toggleKeyframe
} from '@/app/forevector/motion/actions'
import { keyframeAt, sameMoment, valueAt } from '@/app/forevector/motion/keyframes'
import { motionMessages as t } from '@/app/forevector/motion/messages'
import { useMotionPlayback } from '@/app/forevector/motion/playback'
import {
  timelineLayers,
  type TimelineLayer,
  type TimelineProperty
} from '@/app/forevector/motion/timeline'
import KeyframeLane from '@/components/forevector/motion/KeyframeLane.vue'
import PropertyValue from '@/components/forevector/motion/PropertyValue.vue'
import NumberField from '@/components/inputs/NumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import Tip from '@/components/ui/overlay/Tip.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

/** Pixels a second of the timeline takes. */
const SCALE = 200
/** Room before the start, so its label is not cut off. */
const INSET = 12
/** The ruler's marks, in seconds, and the ones that carry a label. */
const TICK = 0.1
const LABEL_EVERY = 5
/** Room past the end of the timeline, in seconds, for keyframes to be dragged into. */
const TAIL = 1

const store = useEditorStore()
const { time, playing, rootId, timeline, toggle, pause, seek } = useMotionPlayback(store)
const settingsUI = usePopoverUI({ content: 'w-60 p-3' })

interface SelectedKeyframe {
  nodeId: string
  address: string
  time: number
}
const selected = ref<SelectedKeyframe[]>([])

const layers = computed<TimelineLayer[]>(() => {
  void store.state.sceneVersion
  const root = rootId.value
  return root ? timelineLayers(store.graph, root, new Set(store.state.selectedIds)) : []
})

function trackOf(nodeId: string, address: string) {
  return store.graph.getNode(nodeId)?.keyframeTracks[address]
}

/** Every keyframe time of a layer's tracks. */
function keyTimes(layer: TimelineLayer): number[] {
  return layer.properties.flatMap(
    (property) => trackOf(layer.id, property.address)?.keyframes.map((key) => key.time) ?? []
  )
}

/** The end of the timeline's drawn length: its duration or its last keyframe, and room after. */
const end = computed(
  () =>
    layers.value
      .flatMap(keyTimes)
      .reduce((last, at) => Math.max(last, at), Math.max(timeline.value.duration, time.value)) +
    TAIL
)
const laneWidth = computed(() => INSET * 2 + end.value * SCALE)
const ticks = computed(() =>
  Array.from({ length: Math.floor(end.value / TICK) + 1 }, (_, index) => ({
    index,
    time: index * TICK,
    labelled: index % LABEL_EVERY === 0
  }))
)

function x(seconds: number): number {
  return INSET + seconds * SCALE
}

function propertyName(property: TimelineProperty): string {
  return property.id ? t.properties[property.id] : property.address
}

function valueOf(nodeId: string, address: string): KeyframeValue | null {
  void store.state.sceneVersion
  const node = store.graph.getNode(nodeId)
  return node ? valueAt(node, address, time.value) : null
}

function keyedAtPlayhead(nodeId: string, address: string): boolean {
  void store.state.sceneVersion
  return keyframeAt(trackOf(nodeId, address), time.value) !== null
}

/** Where a layer's keyframes start and end, for its layer track. */
function span(layer: TimelineLayer): { start: number; end: number } | null {
  const times = keyTimes(layer)
  const [first] = times
  if (first === undefined) return null
  return times.reduce(
    (range, at) => ({ start: Math.min(range.start, at), end: Math.max(range.end, at) }),
    { start: first, end: first }
  )
}

const isSame = (a: SelectedKeyframe, b: SelectedKeyframe) =>
  a.nodeId === b.nodeId && a.address === b.address && sameMoment(a.time, b.time)

function selectedTimes(nodeId: string, address: string): number[] {
  return selected.value
    .filter((key) => key.nodeId === nodeId && key.address === address)
    .map((key) => key.time)
}

/** A click selects the keyframe; Shift adds or takes it away; a selected one stays for a drag. */
function selectKeyframe(nodeId: string, address: string, at: number, additive: boolean) {
  const key = { nodeId, address, time: at }
  const already = selected.value.some((other) => isSame(other, key))
  if (additive)
    selected.value = already
      ? selected.value.filter((other) => !isSame(other, key))
      : [...selected.value, key]
  else if (!already) selected.value = [key]
}

/** Selecting a layer's row selects the layer and all its keyframes, as in Figma. */
function selectLayer(layer: TimelineLayer) {
  store.select([layer.id])
  selected.value = layer.properties.flatMap(
    (property) =>
      trackOf(layer.id, property.address)?.keyframes.map((key) => ({
        nodeId: layer.id,
        address: property.address,
        time: key.time
      })) ?? []
  )
}

function move(nodeId: string, address: string, from: number, to: number) {
  moveKeyframe(store, nodeId, address, from, to)
  selected.value = selected.value.map((key) =>
    isSame(key, { nodeId, address, time: from }) ? { ...key, time: to } : key
  )
}

function ease(nodeId: string, address: string, at: number, easing: Easing) {
  setKeyframeEasing(store, nodeId, address, at, easing)
}

function setValue(nodeId: string, address: string, value: KeyframeValue) {
  setKeyframe(store, nodeId, address, time.value, value)
}

function deleteSelected() {
  const groups = groupBy(selected.value, (key) => `${key.nodeId}\n${key.address}`)
  for (const keys of Object.values(groups)) {
    const [first] = keys
    if (first)
      deleteKeyframes(
        store,
        first.nodeId,
        first.address,
        keys.map((key) => key.time)
      )
  }
  selected.value = []
}

/** Delete removes the selected keyframes; Space plays and pauses, as in Figma's timeline. */
function onKeydown(event: KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLInputElement) return
  if ((event.key === 'Delete' || event.key === 'Backspace') && selected.value.length > 0) {
    event.preventDefault()
    deleteSelected()
  } else if (event.code === 'Space' && !(target instanceof HTMLButtonElement)) {
    // Not the hand tool's Space: the timeline plays.
    event.preventDefault()
    event.stopPropagation()
    toggle()
  }
}

function scrub(event: PointerEvent) {
  const lane = event.currentTarget
  if (!(lane instanceof HTMLElement)) return
  if (event.type === 'pointerdown') {
    pause()
    lane.setPointerCapture(event.pointerId)
  } else if (!lane.hasPointerCapture(event.pointerId)) return
  seek((event.clientX - lane.getBoundingClientRect().left - INSET) / SCALE)
}

const durationMs = computed(() => Math.round(timeline.value.duration * 1000))
const loopOptions = [
  { value: 'once', label: t.playOnce },
  { value: 'loop', label: t.loop }
]

function setDuration(ms: number) {
  if (rootId.value) setTimeline(store, rootId.value, { duration: Math.max(0.01, ms / 1000) })
}

function setLoop(mode: string) {
  if (rootId.value) setTimeline(store, rootId.value, { loop: mode === 'loop' })
}
</script>

<template>
  <section
    data-canvas-obstacle
    data-motion-timeline
    data-test-id="fv-motion-timeline"
    tabindex="-1"
    :aria-label="t.timeline"
    class="absolute inset-x-0 bottom-0 z-10 flex h-[12.5rem] flex-col border-t border-border bg-canvas text-surface outline-none"
    @keydown="onKeydown"
  >
    <div class="min-h-0 flex-1 overflow-auto">
      <!-- Time runs left to right in any reading direction, as a ruler's numbers do. -->
      <div dir="ltr" class="relative min-w-full" :style="{ width: `calc(15rem + ${laneWidth}px)` }">
        <div class="sticky top-0 z-20 flex h-8 border-b border-border bg-canvas">
          <div
            class="sticky inset-s-0 z-10 flex w-[15rem] shrink-0 items-center gap-0.5 border-e border-border bg-canvas px-1.5"
          >
            <IconButton
              :label="playing ? t.pause : t.play"
              :disabled="!rootId"
              data-test-id="motion-play"
              @click="toggle"
            >
              <icon-lucide-pause v-if="playing" class="size-3.5" />
              <icon-lucide-play v-else class="size-3.5" />
            </IconButton>
            <NumberField
              class="w-20"
              :model-value="Math.round(time * 1000)"
              :min="0"
              suffix="ms"
              :aria-label="t.currentTime"
              data-test-id="motion-time"
              @update:model-value="(ms: number) => seek(ms / 1000)"
              @commit="(ms: number) => seek(ms / 1000)"
            />
            <AppPopoverRoot>
              <Tip :label="t.settings">
                <PopoverTrigger
                  class="ms-auto flex size-6 cursor-pointer items-center justify-center rounded text-muted hover:bg-hover hover:text-surface disabled:opacity-50"
                  :disabled="!rootId"
                  :aria-label="t.settings"
                  data-test-id="motion-settings"
                >
                  <icon-lucide-settings-2 class="size-3.5" />
                </PopoverTrigger>
              </Tip>
              <PopoverPortal>
                <PopoverContent
                  :class="settingsUI.content"
                  side="top"
                  align="start"
                  :side-offset="8"
                >
                  <div class="grid grid-cols-[5rem_1fr] items-center gap-2 text-xs">
                    <span class="text-muted">{{ t.duration }}</span>
                    <NumberField
                      :model-value="durationMs"
                      :min="10"
                      suffix="ms"
                      :aria-label="t.duration"
                      data-test-id="motion-duration"
                      @commit="setDuration"
                    />
                    <span class="text-muted">{{ t.loop }}</span>
                    <AppSelect
                      :model-value="timeline.loop ? 'loop' : 'once'"
                      :options="loopOptions"
                      data-test-id="motion-loop"
                      @update:model-value="(mode) => setLoop(String(mode))"
                    />
                  </div>
                </PopoverContent>
              </PopoverPortal>
            </AppPopoverRoot>
          </div>
          <div
            class="relative flex-1 cursor-ew-resize"
            data-test-id="motion-ruler"
            @pointerdown="scrub"
            @pointermove="scrub"
          >
            <div
              class="pointer-events-none absolute inset-y-0 inset-e-0 bg-hover"
              :style="{ left: `${x(timeline.duration)}px` }"
            />
            <div
              v-for="tick in ticks"
              :key="tick.index"
              class="pointer-events-none absolute inset-y-0"
              :style="{ left: `${x(tick.time)}px` }"
            >
              <div class="absolute top-0 w-px bg-border" :class="tick.labelled ? 'h-2' : 'h-1'" />
              <span
                v-if="tick.labelled"
                class="absolute bottom-1.5 -translate-x-1/2 font-mono text-2xs whitespace-nowrap text-muted tabular-nums"
              >
                {{ Math.round(tick.time * 1000) }}ms
              </span>
            </div>
            <div
              class="pointer-events-none absolute inset-y-0 w-px bg-accent"
              :style="{ left: `${x(time)}px` }"
            >
              <div
                class="absolute top-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-b-sm bg-accent"
              />
            </div>
          </div>
        </div>

        <p v-if="!rootId" class="sticky inset-s-0 w-[15rem] px-3 py-2 text-xs text-muted">
          {{ t.noTimeline }}
        </p>
        <template v-for="layer in layers" :key="layer.id">
          <div class="flex h-8" data-test-id="motion-layer">
            <button
              type="button"
              class="sticky inset-s-0 z-10 flex w-[15rem] shrink-0 items-center truncate border-e border-border bg-canvas pe-2 text-start text-xs font-medium hover:bg-hover"
              :class="store.state.selectedIds.has(layer.id) ? 'text-surface' : 'text-muted'"
              :style="{ paddingInlineStart: `${0.75 + layer.depth * 0.75}rem` }"
              @click="selectLayer(layer)"
            >
              {{ layer.name }}
            </button>
            <div class="relative flex-1" @pointerdown="selected = []">
              <div
                v-if="span(layer)"
                class="absolute top-1/2 h-4 -translate-y-1/2 rounded bg-accent/15"
                :style="{
                  left: `${x(span(layer)?.start ?? 0) - 6}px`,
                  width: `${((span(layer)?.end ?? 0) - (span(layer)?.start ?? 0)) * SCALE + 12}px`
                }"
              />
            </div>
          </div>
          <div
            v-for="property in layer.properties"
            :key="property.address"
            class="flex h-7"
            v-test-id="`motion-property-${property.id ?? property.address}`"
          >
            <div
              class="sticky inset-s-0 z-10 flex w-[15rem] shrink-0 items-center gap-1 border-e border-border bg-canvas pe-1 text-xs"
              :style="{ paddingInlineStart: `${1.5 + layer.depth * 0.75}rem` }"
            >
              <span class="min-w-0 flex-1 truncate text-muted">{{ propertyName(property) }}</span>
              <PropertyValue
                v-if="valueOf(layer.id, property.address)"
                :value="valueOf(layer.id, property.address) ?? { type: 'FLOAT', value: 0 }"
                :property="property.id"
                :label="`${layer.name} ${propertyName(property)}`"
                @set="(value) => setValue(layer.id, property.address, value)"
              />
              <IconButton
                :label="
                  keyedAtPlayhead(layer.id, property.address) ? t.removeKeyframe : t.addKeyframe
                "
                :data-test-id="`motion-keyframe-button-${property.id ?? property.address}`"
                @click="toggleKeyframe(store, layer.id, property.address, time)"
              >
                <icon-lucide-diamond
                  class="size-3 text-accent"
                  :class="keyedAtPlayhead(layer.id, property.address) ? 'fill-current' : ''"
                />
              </IconButton>
            </div>
            <div class="relative flex-1" @pointerdown="selected = []">
              <KeyframeLane
                :track="trackOf(layer.id, property.address)"
                :scale="SCALE"
                :inset="INSET"
                :playhead="time"
                :selected-times="selectedTimes(layer.id, property.address)"
                :label="`${layer.name} ${propertyName(property)}`"
                @select="(at, additive) => selectKeyframe(layer.id, property.address, at, additive)"
                @move="(from, to) => move(layer.id, property.address, from, to)"
                @seek="seek"
                @ease="(at, easing) => ease(layer.id, property.address, at, easing)"
              />
            </div>
          </div>
        </template>

        <div
          class="pointer-events-none absolute top-8 bottom-0 z-[5] w-px bg-accent"
          :style="{ left: `calc(15rem + ${x(time)}px)` }"
        />
      </div>
    </div>
  </section>
</template>
