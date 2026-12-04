<script setup lang="ts">
/**
 * An instance's title in the Design panel's header, as Figma UI3's: its name with a chevron,
 * which opens the Swap instance menu. The menu searches this file's components and the enabled
 * libraries', in a grid of previews or a list, and swaps the instance to the one chosen.
 */
import { computed, ref, shallowRef } from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import {
  swapChoices,
  swapListing,
  swapPickerView,
  swapToChoice,
  type SwapChoice
} from '@/app/forevector/instances/swap'
import { useLibraryService } from '@/app/libraries'
import AssetThumbnail from '@/components/assets-panel/AssetThumbnail.vue'
import AppPicker from '@/components/ui/select/AppPicker.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import { ASSET_GRID_THUMBNAIL_SIZE, ASSET_LIST_THUMBNAIL_SIZE } from '@/constants'

const { node } = defineProps<{ node: SceneNode }>()

const store = useEditorStore()
const libraries = useLibraryService()
const panels = useMessages('panels')
const instances = useMessages('panels/instances')
const libraryMessages = useMessages('panels/libraries')
const common = useMessages('common')

const open = ref(false)
// Read as the menu opens, so it lists what the file and its libraries hold then.
const choices = shallowRef<SwapChoice[]>([])
const byValue = computed(() => new Map(choices.value.map((choice) => [choice.value, choice])))
function updateOpen(value: boolean) {
  if (value) choices.value = swapChoices(store, node, libraries.enabledAssets.value)
  open.value = value
}

const selected = computed(() => swapListing(store, node) ?? undefined)
const viewOptions = computed(() => [
  { value: 'grid', label: libraryMessages.value.gridView },
  { value: 'list', label: libraryMessages.value.listView }
])
const grid = computed(() => swapPickerView.value === 'grid')
// Figma's grid of previews, three to a row; the list names each with its description.
// The preview fills its cell in the grid; in the list it keeps the Assets panel's size.
const pickerUI = computed(() =>
  grid.value
    ? {
        content: 'h-96 w-72',
        item: 'aspect-square data-[selected]:ring-1 data-[selected]:ring-primary',
        leading: '[&>[data-slot=asset-thumbnail]]:size-full'
      }
    : { content: 'w-72', leading: 'size-10 border-0 bg-transparent' }
)

function pick(value: string) {
  void swapToChoice(store, libraries, [node.id], value)
}

// Aura's property menu button, as the layer type's title in the same place has.
const trigger =
  '-ms-2 flex h-6 max-w-full min-w-0 cursor-default items-center gap-1.5 rounded px-2 text-start hover:bg-hover data-[state=open]:bg-hover'
</script>

<template>
  <AppPicker
    :open="open"
    :heading="instances.swapInstance"
    :items="choices"
    :selected="selected"
    :layout="grid ? 'gallery' : 'list'"
    :search-placeholder="panels.searchInstances"
    :empty-label="panels.noComponentsFound"
    :close-label="common.close"
    :ui="pickerUI"
    @update:open="updateOpen"
    @select="pick"
  >
    <template #trigger>
      <button
        type="button"
        :class="trigger"
        :aria-label="instances.swapInstance"
        data-test-id="instance-swap"
      >
        <span class="truncate">{{ node.name }}</span>
        <icon-lucide-chevron-down class="size-4 shrink-0 text-muted" />
      </button>
    </template>
    <template #actions>
      <SegmentedControl
        v-model="swapPickerView"
        data-test-id="instance-swap-view"
        :options="viewOptions"
        :label="libraryMessages.assetView"
        :ui="{ root: 'w-16', item: 'px-1' }"
      >
        <template #option="{ option }">
          <icon-lucide-layout-grid v-if="option.value === 'grid'" class="size-3" />
          <icon-lucide-list v-else class="size-3" />
        </template>
      </SegmentedControl>
    </template>
    <template #leading="{ item }">
      <AssetThumbnail
        :node-id="byValue.get(item.value)?.nodeId"
        :png="byValue.get(item.value)?.png"
        :alt="item.label"
        :size="grid ? ASSET_GRID_THUMBNAIL_SIZE : ASSET_LIST_THUMBNAIL_SIZE"
      />
    </template>
    <template v-if="grid && choices.length > 0" #footer="{ highlighted }">
      <p class="flex h-5 items-center gap-1.5 truncate px-1 text-2xs text-muted">
        <template v-if="highlighted">
          <span class="truncate text-surface">{{ highlighted.label }}</span>
          <span v-if="highlighted.description" class="truncate">{{ highlighted.description }}</span>
        </template>
      </p>
    </template>
  </AppPicker>
</template>
