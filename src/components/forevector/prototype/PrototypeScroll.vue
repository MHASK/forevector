<script setup lang="ts">
import { computed } from 'vue'

import type { OverflowDirection, ScrollBehavior, SceneNode } from '@open-pencil/scene-graph'

import { useEditorStore } from '@/app/editor/active-store'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import { usePrototypeLabels } from './labels'

/**
 * Forevector: Figma UI3's Scroll behavior section: which ways a frame's content scrolls past its
 * edges, and whether a layer scrolls with its frame, stays fixed, or sticks at its top. Every
 * selected layer takes the change, in one undo step.
 */
const { nodes } = defineProps<{ nodes: readonly SceneNode[] }>()
const store = useEditorStore()
const { t } = usePrototypeLabels()

const SCROLLING_TYPES = new Set(['FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE'])
const frames = computed(() => nodes.filter((node) => SCROLLING_TYPES.has(node.type)))
/** Layers inside a frame, which may scroll with it or stay put. */
const children = computed(() => {
  void store.state.sceneVersion
  return nodes.filter((node) => {
    const parent = node.parentId ? store.graph.getNode(node.parentId) : null
    return parent && parent.type !== 'CANVAS' && parent.type !== 'SECTION'
  })
})

const MIXED = 'MIXED'
function shared<T extends string>(values: T[]): T | typeof MIXED {
  return values.every((value) => value === values[0]) ? (values[0] ?? MIXED) : MIXED
}

function setAll(targets: readonly SceneNode[], changes: Partial<SceneNode>, label: string) {
  store.undo.runBatch(label, () => {
    for (const node of targets) store.updateNodeWithUndo(node.id, changes, label)
  })
}

const overflow = computed({
  get: () => shared(frames.value.map((node) => node.overflowDirection)),
  set: (value: string) => {
    if (value !== MIXED)
      setAll(frames.value, { overflowDirection: value as OverflowDirection }, t.value.overflow)
  }
})
const overflowOptions = computed(() => [
  { value: 'NONE', label: t.value.overflowNone },
  { value: 'HORIZONTAL', label: t.value.overflowHorizontal },
  { value: 'VERTICAL', label: t.value.overflowVertical },
  { value: 'BOTH', label: t.value.overflowBoth }
])

const behavior = computed({
  get: () => shared(children.value.map((node) => node.scrollBehavior)),
  set: (value: string) => {
    if (value === MIXED) return
    const targets = children.value
    store.undo.runBatch(t.value.scrollPosition, () => {
      setAll(targets, { scrollBehavior: value as ScrollBehavior }, t.value.scrollPosition)
      if (value === 'FIXED') bringFixedToFront(targets)
    })
  }
})

/**
 * A layer made fixed goes in front of the layers that scroll under it, as Figma UI3 moves it to the
 * top of its frame's layers.
 */
function bringFixedToFront(targets: readonly SceneNode[]) {
  const fixed = new Set(targets.map((node) => node.id))
  for (const parentId of new Set(targets.flatMap((node) => node.parentId ?? []))) {
    const childIds = store.graph.getNode(parentId)?.childIds ?? []
    store.setChildOrder(
      parentId,
      [...childIds.filter((id) => !fixed.has(id)), ...childIds.filter((id) => fixed.has(id))],
      t.value.scrollPosition
    )
  }
}
const behaviorOptions = computed(() => [
  { value: 'SCROLLS', label: t.value.scrollWithParent },
  { value: 'FIXED', label: t.value.scrollFixed },
  { value: 'STICKY_SCROLLS', label: t.value.scrollSticky }
])
</script>

<template>
  <PanelSection
    v-if="frames.length > 0 || children.length > 0"
    :label="t.scrollBehavior"
    data-test-id="prototype-scroll"
  >
    <div class="flex flex-col gap-2">
      <PanelFieldGroup v-if="frames.length > 0" :label="t.overflow">
        <AppSelect
          v-model="overflow"
          :label="t.overflow"
          :options="overflowOptions"
          :placeholder="overflow === MIXED ? '—' : undefined"
          data-property="prototype-overflow"
        />
      </PanelFieldGroup>
      <PanelFieldGroup v-if="children.length > 0" :label="t.scrollPosition">
        <AppSelect
          v-model="behavior"
          :label="t.scrollPosition"
          :options="behaviorOptions"
          :placeholder="behavior === MIXED ? '—' : undefined"
          data-property="prototype-scroll-position"
        />
      </PanelFieldGroup>
    </div>
  </PanelSection>
</template>
