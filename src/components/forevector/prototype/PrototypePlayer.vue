<script setup lang="ts">
import { useElementSize, useEventListener } from '@vueuse/core'
import { noop } from 'es-toolkit/function'
import { tv } from 'tailwind-variants'
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'

import type { CanvasView, EditorState } from '@open-pencil/core'
import type { PrototypeReaction, PrototypeTriggerType } from '@open-pencil/scene-graph'
import { useCanvas } from '@open-pencil/vue/canvas/surface'

import { useEditorStore } from '@/app/editor/active-store'
import { deviceOutline } from '@/app/forevector/prototype/device'
import { keysMatch } from '@/app/forevector/prototype/keys'
import {
  answering,
  hitPath,
  layersAnswering,
  reactionsOf
} from '@/app/forevector/prototype/player/hit'
import {
  closePrototypePlayer,
  framesInOrder,
  type PlayerRequest
} from '@/app/forevector/prototype/player/open'
import { runReaction, type Source } from '@/app/forevector/prototype/player/run'
import { playerLayout, playerScene, type PlayerView } from '@/app/forevector/prototype/player/scene'
import {
  closeOverlay,
  jumpTo,
  moving,
  restart,
  scrollBy,
  settle,
  startPlayer,
  type PlayerState
} from '@/app/forevector/prototype/player/state'
import IconButton from '@/components/ui/button/IconButton.vue'
import { prototypePlayerTheme } from '@/theme/forevector/prototype/player'

import { useCopyPrototypeLink } from './copy-link'
import { usePrototypeLabels } from './labels'

/**
 * Forevector: a prototype played over the editor, as Figma's presentation view: the flow's first
 * frame in the page's device, drawn by its own canvas on the page's background. Presses, hovers,
 * drags, keys and delays run the interactions; the wheel scrolls; R starts over, the arrow keys
 * step through the page's frames, Escape leaves. Nothing here changes the document or the
 * editor's view. Standalone, as a prototype link plays it on its own address, it covers the
 * window and stays: no Close, and Escape leaves nothing. Its bar copies the prototype link.
 */
const { request, standalone = false } = defineProps<{
  request: PlayerRequest
  standalone?: boolean
}>()
/** The frame on show, as it changes, for a prototype link to keep in its address. */
const emit = defineEmits<{ frame: [frameId: string] }>()
const store = useEditorStore()
const { t } = usePrototypeLabels()
const ui = tv(prototypePlayerTheme)()
const root = useTemplateRef<HTMLElement>('root')
const canvasRef = useTemplateRef<HTMLCanvasElement>('canvas')
const { width, height } = useElementSize(root)
const prototypeLink = useCopyPrototypeLink()

/** Room the bar takes at the bottom of the window. */
const BAR_ROOM = 64
const state = shallowRef<PlayerState>(startPlayer(request.pageId, request.startId))
const clock = () => performance.now() / 1000

const page = computed(() => {
  void store.state.sceneVersion
  return store.graph.getNode(request.pageId) ?? null
})
const view = computed<PlayerView>(() => ({
  viewport: { x: width.value, y: height.value },
  bottomRoom: BAR_ROOM,
  device: page.value?.prototypeDevice ?? null,
  background: page.value?.prototypeBackground ?? null
}))

const canvasView: CanvasView = {
  id: 'present',
  scene: () => playerScene(store.graph, state.value, view.value, clock())
}
const getRenderState = (): EditorState => ({ ...store.state, canvasView })
// The canvas sizes only itself: the editor's own viewport stays as it was.
useCanvas(canvasRef, store, { showRulers: false, getRenderState, onViewportResize: noop })

// Moves draw every frame until they end; then the state lets go of them.
let animation = 0
function tick() {
  animation = 0
  const settled = settle(state.value, clock())
  if (settled !== state.value) state.value = settled
  store.requestRepaint()
  if (moving(state.value)) animation = requestAnimationFrame(tick)
}
watch([state, view], () => {
  store.requestRepaint()
  if (!animation && moving(state.value)) animation = requestAnimationFrame(tick)
})
onUnmounted(() => cancelAnimationFrame(animation))

const layout = computed(() => {
  void store.state.sceneVersion
  return playerLayout(store.graph, state.value, view.value, clock())
})

/** The page's frames in reading order, which the arrow keys and the counter follow. */
const order = computed(() => {
  void store.state.sceneVersion
  return framesInOrder(store.graph, request.pageId)
})
const frameName = computed(() => store.graph.getNode(state.value.frameId)?.name ?? '')
const counter = computed(() =>
  t.value.frameCounter({
    current: String(order.value.indexOf(state.value.frameId) + 1),
    total: String(order.value.length)
  })
)

/** The device's outline around its screen, in window pixels. */
const outline = computed(() => {
  const kind = deviceOutline(view.value.device)
  const current = layout.value
  if (kind === 'none' || !current) return null
  const { place, screen } = current
  return {
    kind,
    style: {
      left: `${place.x}px`,
      top: `${place.y}px`,
      width: `${screen.x * place.scale}px`,
      height: `${screen.y * place.scale}px`
    }
  }
})

function setState(next: PlayerState) {
  if (next !== state.value) state.value = next
}

watch(
  () => state.value.frameId,
  (frameId) => emit('frame', frameId)
)

function copyLink() {
  void prototypeLink.copyFor(store, { pageId: request.pageId, startId: state.value.frameId })
}

function openLink(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer')
}

function run(reaction: PrototypeReaction, source: Source) {
  const current = layout.value
  if (!current) return
  setState(
    runReaction(
      { graph: store.graph, layout: current, now: clock(), openLink },
      state.value,
      reaction,
      source
    )
  )
}

/** Runs `reaction` after the trigger's delay, unless the frame changes first. */
const pending = new Set<ReturnType<typeof setTimeout>>()
function runLater(reaction: PrototypeReaction, source: Source) {
  const delay = reaction.trigger.delay * 1000
  if (delay <= 0) return run(reaction, source)
  const frameId = state.value.frameId
  const timer = setTimeout(() => {
    pending.delete(timer)
    if (state.value.frameId === frameId) run(reaction, source)
  }, delay)
  pending.add(timer)
}
function clearPending() {
  for (const timer of pending) clearTimeout(timer)
  pending.clear()
}
onUnmounted(clearPending)

/** The layers from `rootId` down to `id`. */
function pathTo(rootId: string, id: string): string[] {
  const path: string[] = []
  for (let node = store.graph.getNode(id); node; node = store.graph.getNode(node.parentId)) {
    path.unshift(node.id)
    if (node.id === rootId || !node.parentId) break
  }
  return path
}

// After delay runs on the frame on show and on each overlay as it opens.
watch(
  () => [state.value.frameId, state.value.overlays.map((overlay) => overlay.frameId).join(',')],
  () => {
    clearPending()
    const roots = [state.value.frameId, ...state.value.overlays.map((overlay) => overlay.frameId)]
    for (const rootId of roots)
      for (const { layerId, reaction } of layersAnswering(store.graph, rootId, 'AFTER_TIMEOUT')) {
        const path = pathTo(rootId, layerId)
        runLater(reaction, { layerId, path, depth: path.length - 1, rootId })
      }
  },
  { immediate: true }
)

interface Hit {
  rootId: string
  path: string[]
}

/** What is under a point of the window: an overlay's layers, the frame's, or nothing. */
function hitAt(clientX: number, clientY: number): Hit | 'outside' | null {
  const current = layout.value
  const box = root.value?.getBoundingClientRect()
  if (!current || !box) return null
  const x = clientX - box.left
  const y = clientY - box.top
  for (let index = current.overlays.length - 1; index >= 0; index--) {
    const { overlay, place } = current.overlays[index]
    const frame = store.graph.getNode(overlay.frameId)
    if (!frame) continue
    const local = { x: (x - place.x) / place.scale, y: (y - place.y) / place.scale }
    if (local.x >= 0 && local.y >= 0 && local.x <= frame.width && local.y <= frame.height)
      return {
        rootId: frame.id,
        path: hitPath(store.graph, frame.id, local, current.offsets, state.value.variants)
      }
  }
  if (current.overlays.length > 0) return 'outside'
  const local = {
    x: (x - current.place.x) / current.place.scale,
    y: (y - current.place.y) / current.place.scale
  }
  if (local.x < 0 || local.y < 0 || local.x > current.screen.x || local.y > current.screen.y)
    return null
  return {
    rootId: state.value.frameId,
    path: hitPath(store.graph, state.value.frameId, local, current.offsets, state.value.variants)
  }
}

/** Runs the deepest interaction for `trigger` on a hit, as a press passes up through layers. */
function fire(hit: Hit, trigger: PrototypeTriggerType): boolean {
  const found = answering(store.graph, hit.path, trigger)
  if (!found) return false
  runLater(found.reaction, {
    layerId: found.layerId,
    path: hit.path,
    depth: found.depth,
    rootId: hit.rootId
  })
  return true
}

/** The state to go back to when a While hovering or While pressing ends. */
type Held = { layerId: string; before: PlayerState }
let hovered: string[] = []
let hoverHeld: Held | null = null
let pressHeld: Held | null = null
let press: { hit: Hit; x: number; y: number; dragged: boolean } | null = null
const cursor = shallowRef('default')

function hold(hit: Hit, trigger: 'ON_HOVER' | 'ON_PRESS'): Held | null {
  const found = answering(store.graph, hit.path, trigger)
  if (!found) return null
  const before = state.value
  run(found.reaction, {
    layerId: found.layerId,
    path: hit.path,
    depth: found.depth,
    rootId: hit.rootId
  })
  return { layerId: found.layerId, before }
}

function release(held: Held | null) {
  if (!held) return
  const { before } = held
  setState({
    ...state.value,
    frameId: before.frameId,
    history: before.history,
    overlays: before.overlays,
    variants: before.variants,
    move: null
  })
}

function onPointerMove(event: PointerEvent) {
  const hit = hitAt(event.clientX, event.clientY)
  const path = hit && hit !== 'outside' ? hit.path : []
  if (press && !press.dragged && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 4) {
    press.dragged = true
    fire(press.hit, 'ON_DRAG')
  }
  const entered = path.filter((id) => !hovered.includes(id))
  const left = hovered.filter((id) => !path.includes(id))
  hovered = path
  if (hoverHeld && left.includes(hoverHeld.layerId)) {
    release(hoverHeld)
    hoverHeld = null
  }
  if (hit && hit !== 'outside') {
    for (const id of left)
      for (const reaction of reactionsOf(store.graph, id))
        if (reaction.trigger.type === 'MOUSE_LEAVE')
          runLater(reaction, { layerId: id, path: [id], depth: 0, rootId: hit.rootId })
    for (const id of entered) {
      const depth = path.indexOf(id)
      for (const reaction of reactionsOf(store.graph, id))
        if (reaction.trigger.type === 'MOUSE_ENTER')
          runLater(reaction, { layerId: id, path, depth, rootId: hit.rootId })
    }
    if (!hoverHeld && entered.length > 0) hoverHeld = hold(hit, 'ON_HOVER')
  }
  const clickable = path.some((id) =>
    reactionsOf(store.graph, id).some((reaction) => reaction.trigger.type !== 'AFTER_TIMEOUT')
  )
  cursor.value = clickable ? 'pointer' : 'default'
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0 || inBar(event)) return
  root.value?.focus()
  const hit = hitAt(event.clientX, event.clientY)
  if (!hit || hit === 'outside') {
    press = null
    return
  }
  press = { hit, x: event.clientX, y: event.clientY, dragged: false }
  fire(hit, 'MOUSE_DOWN')
  pressHeld = hold(hit, 'ON_PRESS')
}

function onPointerUp(event: PointerEvent) {
  if (event.button !== 0 || inBar(event)) return
  const hit = hitAt(event.clientX, event.clientY)
  if (hit === 'outside') {
    const top = state.value.overlays.at(-1)
    if (top?.settings.closeOnClickOutside) setState(closeOverlay(state.value, top.frameId, clock()))
  } else if (hit) fire(hit, 'MOUSE_UP')
  if (pressHeld) {
    release(pressHeld)
    pressHeld = null
  } else if (press && !press.dragged) fire(press.hit, 'ON_CLICK')
  press = null
}

function onWheel(event: WheelEvent) {
  const hit = hitAt(event.clientX, event.clientY)
  const current = layout.value
  if (!hit || hit === 'outside' || !current) return
  event.preventDefault()
  const ids = [...hit.path].reverse()
  for (const id of ids) {
    const container = current.containers.get(id)
    if (!container) continue
    const dx = container.max.x > 0 ? event.deltaX || (event.shiftKey ? event.deltaY : 0) : 0
    const dy = container.max.y > 0 && !event.shiftKey ? event.deltaY : 0
    if (dx === 0 && dy === 0) continue
    setState(scrollBy(state.value, container.id, { x: dx, y: dy }, container.max, clock()))
    return
  }
}

function step(by: number) {
  const index = order.value.indexOf(state.value.frameId)
  const next = order.value[index + by]
  if (next) setState(jumpTo(state.value, next))
}

/** Whether an event belongs to the player's bar, whose buttons take their own presses. */
function inBar(event: Event): boolean {
  return event
    .composedPath()
    .some((target) => target instanceof HTMLElement && target.dataset.playerBar === 'true')
}

// The window's keys, before the editor behind the player hears them.
useEventListener(
  window,
  'keydown',
  (event: KeyboardEvent) => {
    if (event.isComposing) return
    event.stopPropagation()
    const roots = [state.value.frameId, ...state.value.overlays.map((overlay) => overlay.frameId)]
    for (const rootId of roots.toReversed())
      for (const { layerId, reaction } of layersAnswering(store.graph, rootId, 'ON_KEY_DOWN'))
        if (keysMatch(reaction.trigger.keyCodes, event)) {
          event.preventDefault()
          const path = pathTo(rootId, layerId)
          return run(reaction, { layerId, path, depth: path.length - 1, rootId })
        }
    if (event.key === 'Escape') {
      if (!standalone) closePrototypePlayer()
    } else if (event.key === 'r' || event.key === 'R') setState(restart(state.value))
    else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') step(1)
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') step(-1)
    else if (inBar(event)) return
    event.preventDefault()
  },
  { capture: true }
)

onMounted(() => root.value?.focus())
</script>

<template>
  <div
    ref="root"
    tabindex="-1"
    dir="ltr"
    role="application"
    :aria-label="t.present"
    data-test-id="prototype-player"
    :class="ui.root()"
    :style="{ cursor }"
    @pointermove="onPointerMove"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
    @wheel="onWheel"
    @contextmenu.prevent
  >
    <canvas ref="canvas" :class="ui.canvas()" />
    <div
      v-if="outline"
      :class="ui.device({ kind: outline.kind })"
      :style="outline.style"
      aria-hidden="true"
    >
      <div v-if="outline.kind === 'desktop'" :class="ui.stand()" />
    </div>
    <div :class="ui.bar()" data-player-bar="true">
      <span :class="ui.name()">{{ frameName }}</span>
      <span :class="ui.counter()">{{ counter }}</span>
      <IconButton
        :label="t.previousFrame"
        data-test-id="prototype-player-previous"
        @click="step(-1)"
      >
        <icon-lucide-chevron-left class="size-3.5" data-direction="reading" />
      </IconButton>
      <IconButton :label="t.nextFrame" data-test-id="prototype-player-next" @click="step(1)">
        <icon-lucide-chevron-right class="size-3.5" data-direction="reading" />
      </IconButton>
      <IconButton
        :label="t.restart"
        data-test-id="prototype-player-restart"
        @click="setState(restart(state))"
      >
        <icon-lucide-rotate-ccw class="size-3.5" />
      </IconButton>
      <IconButton
        :label="t.copyPrototypeLink"
        data-test-id="prototype-player-copy-link"
        @click="copyLink"
      >
        <icon-lucide-link class="size-3.5" />
      </IconButton>
      <IconButton
        v-if="!standalone"
        :label="t.closePlayer"
        data-test-id="prototype-player-close"
        @click="closePrototypePlayer()"
      >
        <icon-lucide-x class="size-3.5" />
      </IconButton>
    </div>
  </div>
</template>
