<script setup lang="ts">
/**
 * A component's description and documentation link under the Design panel's header, as Figma
 * shows them under an instance's component name: the selected component's own, or an instance's
 * main component's (a variant without one shows its set's). A long description folds behind
 * Show more. Nothing shows when there is neither.
 */
import { computed, ref, watch } from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import { instanceMainComponent } from '@open-pencil/scene-graph/instances'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { openExternalLink } from '@/app/shell/ui'

const { node } = defineProps<{ node: SceneNode }>()

const store = useEditorStore()
const panels = useMessages('panels')
const instances = useMessages('panels/instances')

/** The component whose documentation the selection shows. */
const documented = useSceneComputed(() => {
  const component = node.type === 'INSTANCE' ? instanceMainComponent(store.graph, node) : node
  if (!component) return null
  const parent = component.parentId ? store.graph.getNode(component.parentId) : undefined
  const set = parent?.type === 'COMPONENT_SET' ? parent : undefined
  return {
    description: component.symbolDescription || set?.symbolDescription || '',
    link: component.symbolLinks[0]?.uri ?? set?.symbolLinks[0]?.uri ?? ''
  }
})

/** Beyond this many characters a description folds, as Figma's does after a few lines. */
const FOLD_AFTER = 140
const expanded = ref(false)
watch(
  () => node.id,
  () => {
    expanded.value = false
  }
)
const folds = computed(() => (documented.value?.description.length ?? 0) > FOLD_AFTER)
</script>

<template>
  <div
    v-if="documented && (documented.description || documented.link)"
    data-test-id="component-docs-summary"
    class="flex flex-col items-start gap-1 border-b border-border px-3 pt-0.5 pb-2"
  >
    <p
      v-if="documented.description"
      :class="[
        'text-2xs leading-4 whitespace-pre-line text-muted',
        folds && !expanded && 'line-clamp-3'
      ]"
    >
      {{ documented.description }}
    </p>
    <button
      v-if="folds"
      type="button"
      class="text-2xs leading-4 text-surface hover:underline"
      @click="expanded = !expanded"
    >
      {{ expanded ? instances.showLess : instances.showMore }}
    </button>
    <button
      v-if="documented.link"
      type="button"
      data-test-id="component-docs-open"
      class="flex max-w-full items-center gap-1 text-2xs leading-4 text-surface hover:underline"
      @click="openExternalLink(documented.link)"
    >
      <icon-lucide-book-open class="size-3 shrink-0 text-muted" />
      <span class="truncate">{{ panels.openDocumentation }}</span>
    </button>
  </div>
</template>
