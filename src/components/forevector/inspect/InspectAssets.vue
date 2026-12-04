<script setup lang="ts">
import { ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { exportSettingLabel } from '@/app/forevector/export/settings'
import {
  assetExportRequests,
  assetImageFile,
  type InspectAsset
} from '@/app/forevector/inspect/assets'
import { nodeIcon } from '@/components/icons'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

/**
 * The selection's assets, as Figma's Dev Mode lists them: each layer set to export with its
 * formats, and each image fill as the file it was placed from, to download one by one or together.
 */
const { assets } = defineProps<{ assets: InspectAsset[] }>()

const store = useEditorStore()
const inspect = useMessages('panels/inspect')
const busy = ref(false)

function formats(asset: InspectAsset): string {
  if (asset.kind === 'image') return inspect.value.originalImage
  return asset.settings.map(exportSettingLabel).join(', ')
}

function icon(asset: InspectAsset) {
  const node = store.graph.getNode(asset.nodeId)
  return node ? nodeIcon(node) : undefined
}

async function download(list: readonly InspectAsset[]) {
  if (busy.value) return
  busy.value = true
  try {
    const requests = list.flatMap((asset) => assetExportRequests(store.graph, asset))
    const images = list.flatMap((asset) => assetImageFile(store.graph, asset) ?? [])
    const zipName = list.length === 1 ? list[0].name : undefined
    await store.exportTargets(requests, images, zipName)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <PanelSection :label="inspect.assets" data-test-id="inspect-assets">
    <template v-if="assets.length > 1" #actions>
      <AppButton
        size="xs"
        variant="ghost"
        color="neutral"
        :disabled="busy"
        data-test-id="inspect-assets-download-all"
        @click="download(assets)"
      >
        {{ inspect.downloadAll }}
      </AppButton>
    </template>
    <AppPlaceholder
      v-if="assets.length === 0"
      :label="inspect.noAssets"
      :description="inspect.noAssetsHint"
      :fill="false"
      size="compact"
    />
    <ul v-else class="flex flex-col">
      <li
        v-for="asset in assets"
        :key="`${asset.kind}:${asset.nodeId}:${asset.kind === 'image' ? asset.imageHash : ''}`"
        class="flex min-h-8 min-w-0 items-center gap-2"
      >
        <component :is="icon(asset)" class="size-3.5 shrink-0 text-muted" aria-hidden="true" />
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="truncate text-2xs text-surface">{{ asset.name }}</span>
          <span class="truncate text-3xs text-muted">{{ formats(asset) }}</span>
        </div>
        <IconButton
          :label="inspect.downloadAsset({ name: asset.name })"
          :disabled="busy"
          data-test-id="inspect-asset-download"
          @click="download([asset])"
        >
          <icon-lucide-download class="size-3.5" />
        </IconButton>
      </li>
    </ul>
  </PanelSection>
</template>
