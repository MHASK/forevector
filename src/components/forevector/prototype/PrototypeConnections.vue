<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, h, shallowRef, useTemplateRef, type FunctionalComponent } from 'vue'

import {
  screenToWorld,
  worldRectToScreen,
  type ViewportTransform
} from '@open-pencil/core/geometry'
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

import { useEditorStore } from '@/app/editor/active-store'
import {
  curveBetween,
  curveToPoint,
  flowLabels,
  frameAt,
  pageConnections,
  startOf,
  type Connection
} from '@/app/forevector/prototype/connections'
import { editPrototype } from '@/app/forevector/prototype/edit'
import {
  newReaction,
  removeAction,
  replaceAction,
  replaceReaction
} from '@/app/forevector/prototype/model'
import { prototypeTabShown } from '@/app/forevector/prototype/tab'
import { prototypeConnectionsTheme } from '@/theme/forevector/prototype/connections'

import { usePrototypeLabels } from './labels'

/**
 * Forevector: the prototype on the canvas while the Prototype tab shows, as Figma draws it: a
 * curve with an arrowhead from each layer to where its interactions go, each flow's name beside
 * its first frame, and on the selected layer the handle that connects it. Dragging the handle to
 * a frame adds On click, Navigate to that frame; dragging a connection's end to another frame
 * moves it there, and letting go of it over empty canvas takes it away. Each is one undo step.
 */
const { view } = defineProps<{
  /** The pan and zoom the canvas was last drawn with. */
  view: ViewportTransform
}>()
const store = useEditorStore()
const { t } = usePrototypeLabels()
const ui = tv(prototypeConnectionsTheme)()
const root = useTemplateRef<HTMLElement>('root')

const connections = computed(() => {
  if (!prototypeTabShown.value) return []
  void store.state.sceneVersion
  return pageConnections(store.graph, store.state.currentPageId)
})
const flows = computed(() => {
  if (!prototypeTabShown.value) return []
  void store.state.sceneVersion
  return flowLabels(store.graph, store.state.currentPageId)
})

const boxOf = (id: string): Rect => worldRectToScreen(view, store.graph.getAbsoluteBounds(id))

interface Drag {
  sourceId: string
  /** The connection whose end is dragged; none for a new one from the handle. */
  existing: Connection | null
  pointer: Vector
  target: string | null
}
const drag = shallowRef<Drag | null>(null)

const selected = computed(() => store.state.selectedIds)
/** The one selected layer, which wears the handle. */
const handleSource = computed(() => {
  if (!prototypeTabShown.value || selected.value.size !== 1) return null
  void store.state.sceneVersion
  const [id] = selected.value
  const node = store.graph.getNode(id)
  if (!node || node.type === 'CANVAS' || node.type === 'SECTION' || !node.visible) return null
  return node.id
})

const drawn = computed(() =>
  connections.value.flatMap((connection) => {
    const moving =
      drag.value?.existing?.reactionId === connection.reactionId &&
      drag.value.existing.actionIndex === connection.actionIndex &&
      drag.value.existing.sourceId === connection.sourceId
    if (moving) return []
    const curve = curveBetween(boxOf(connection.sourceId), boxOf(connection.destinationId))
    const chosen = selected.value.has(connection.sourceId)
    return [
      {
        key: `${connection.sourceId}:${connection.reactionId}:${connection.actionIndex}`,
        connection,
        curve,
        chosen,
        muted: selected.value.size > 0 && !chosen
      }
    ]
  })
)

const labels = computed(() =>
  flows.value.map((flow) => {
    const box = boxOf(flow.frameId)
    return { ...flow, style: { left: `${box.x}px`, top: `${box.y}px` } }
  })
)

const handle = computed(() => {
  const id = handleSource.value
  if (!id || drag.value) return null
  const box = boxOf(id)
  return startOf(box, { x: box.x + box.width + 1, y: box.y })
})

const dragCurve = computed(() => {
  const current = drag.value
  if (!current) return null
  const from = boxOf(current.sourceId)
  return current.target
    ? curveBetween(from, boxOf(current.target))
    : curveToPoint(from, current.pointer)
})
const targetBox = computed(() => (drag.value?.target ? boxOf(drag.value.target) : null))

function local(event: PointerEvent): Vector {
  const box = root.value?.getBoundingClientRect()
  return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) }
}

function begin(event: PointerEvent, sourceId: string, existing: Connection | null) {
  if (event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()
  drag.value = { sourceId, existing, pointer: local(event), target: null }
}

// While a connection is dragged the window follows the pointer, wherever it goes.
const following = () => (drag.value ? window : null)
useEventListener(following, 'pointermove', move)
useEventListener(following, 'pointerup', end)
useEventListener(following, 'pointercancel', cancel)

function move(event: PointerEvent) {
  const current = drag.value
  if (!current) return
  const pointer = local(event)
  const world = screenToWorld(view, pointer)
  const target = frameAt(store.graph, store.state.currentPageId, world, current.sourceId)
  drag.value = { ...current, pointer, target }
}

function end() {
  const current = drag.value
  drag.value = null
  if (!current) return
  const source = store.graph.getNode(current.sourceId)
  if (!source) return
  const { existing, target } = current
  if (!existing) {
    if (target)
      editPrototype(
        store,
        source.id,
        { reactions: [...source.reactions, newReaction(target)] },
        t.value.addInteraction
      )
    return
  }
  if (!target) {
    editPrototype(
      store,
      source.id,
      { reactions: removeAction(source.reactions, existing.reactionId, existing.actionIndex) },
      t.value.removeInteraction
    )
    return
  }
  if (target === existing.destinationId) return
  editPrototype(
    store,
    source.id,
    {
      reactions: replaceReaction(source.reactions, existing.reactionId, (reaction) =>
        replaceAction(reaction, existing.actionIndex, (action) =>
          action.type === 'NODE' ? { ...action, destinationId: target } : action
        )
      )
    },
    t.value.interactionDetails
  )
}

function cancel() {
  drag.value = null
}

// Curves, not icons: drawn by hand from the connections' geometry.
const Lines: FunctionalComponent = (_, { slots }) =>
  h('svg', { class: ui.svg(), 'aria-hidden': 'true' }, slots.default?.())
</script>

<template>
  <div
    v-if="prototypeTabShown"
    ref="root"
    :class="ui.root()"
    data-test-id="prototype-connections"
    aria-hidden="true"
  >
    <Lines>
      <rect
        v-if="targetBox"
        :x="targetBox.x"
        :y="targetBox.y"
        :width="targetBox.width"
        :height="targetBox.height"
        :class="ui.target()"
      />
      <g
        v-for="item in drawn"
        :key="item.key"
        :class="ui.connection({ muted: item.muted })"
        data-test-id="prototype-connection"
      >
        <path :d="item.curve.path" :class="ui.line()" />
        <path :d="item.curve.head" :class="ui.head()" />
      </g>
      <g v-if="dragCurve" :class="ui.connection()">
        <path :d="dragCurve.path" :class="ui.line()" />
        <path :d="dragCurve.head" :class="ui.head()" />
      </g>
    </Lines>
    <div
      v-for="flow in labels"
      :key="flow.frameId"
      :class="ui.flow()"
      :style="flow.style"
      data-test-id="prototype-flow-label"
    >
      <icon-lucide-play :class="ui.flowIcon()" />
      <span :class="ui.flowName()">{{ flow.name }}</span>
    </div>
    <template v-for="item in drawn" :key="`end-${item.key}`">
      <span
        v-if="item.chosen && !drag"
        :class="ui.end()"
        :style="{ left: `${item.curve.end.x}px`, top: `${item.curve.end.y}px` }"
        data-test-id="prototype-connection-end"
        @pointerdown="begin($event, item.connection.sourceId, item.connection)"
      />
    </template>
    <span
      v-if="handle && handleSource"
      :class="ui.handle()"
      :style="{ left: `${handle.x}px`, top: `${handle.y}px` }"
      data-test-id="prototype-connect-handle"
      @pointerdown="begin($event, handleSource, null)"
    >
      <icon-lucide-plus :class="ui.handleIcon()" />
    </span>
  </div>
</template>
