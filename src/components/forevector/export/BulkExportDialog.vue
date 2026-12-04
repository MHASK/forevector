<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import {
  bulkExportFileCount,
  bulkExportOpen,
  bulkExportRequests,
  layersWithExports,
  type BulkExportLayer
} from '@/app/forevector/export/bulk'
import { exportSettingLabel } from '@/app/forevector/export/settings'
import { nodeIcon } from '@/components/icons'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialog from '@/components/ui/dialog/AppDialog.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'

/**
 * Export (⇧⌘E), as Figma's: every layer in the file with export settings, ticked to export, and
 * one download for the lot, a zip when it makes more than one file. The desktop app saves the zip
 * where the save dialog says.
 */
const store = useEditorStore()
const messages = useMessages('panels/export')
const open = bulkExportOpen(store)

const layers = shallowRef<BulkExportLayer[]>([])
const ticked = ref(new Set<string>())
const exporting = ref(false)
const failure = ref<string | null>(null)

// The list is read when the dialog opens, every layer ticked, as Figma opens it.
watch(
  open,
  (shown) => {
    if (!shown) return
    layers.value = layersWithExports(store.graph)
    ticked.value = new Set(layers.value.map((layer) => layer.nodeId))
    failure.value = null
  },
  { immediate: true }
)

const pages = computed(() => new Set(layers.value.map((layer) => layer.pageName)).size)
const files = computed(() => bulkExportFileCount(layers.value, ticked.value))
const allTicked = computed<boolean | 'indeterminate'>(() => {
  if (ticked.value.size === 0) return false
  return ticked.value.size === layers.value.length ? true : 'indeterminate'
})

function tick(nodeId: string, on: boolean) {
  const next = new Set(ticked.value)
  if (on) next.add(nodeId)
  else next.delete(nodeId)
  ticked.value = next
}

function tickAll(on: boolean) {
  ticked.value = on ? new Set(layers.value.map((layer) => layer.nodeId)) : new Set()
}

function icon(layer: BulkExportLayer) {
  const node = store.graph.getNode(layer.nodeId)
  return node ? nodeIcon(node) : undefined
}

function details(layer: BulkExportLayer): string {
  const formats = layer.settings.map(exportSettingLabel).join(', ')
  return pages.value > 1 ? `${layer.pageName} · ${formats}` : formats
}

async function exportTicked() {
  if (exporting.value || files.value === 0) return
  exporting.value = true
  failure.value = null
  try {
    const requests = bulkExportRequests(store.graph, layers.value, ticked.value)
    const saved = await store.exportTargets(requests, [], store.state.documentName || undefined)
    if (saved) open.value = false
  } catch (error) {
    failure.value = messages.value.exportFailed({ message: errorMessage(error) })
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <AppDialog
    v-model:open="open"
    :heading="messages.dialogTitle"
    :description="messages.dialogDescription"
    size="md"
    data-test-id="bulk-export-dialog"
  >
    <AppPlaceholder
      v-if="layers.length === 0"
      :label="messages.noLayers"
      :description="messages.noLayersHint"
      :fill="false"
      size="compact"
    />
    <div v-else class="flex flex-col">
      <label class="flex h-8 items-center gap-2 border-b border-border text-xs text-surface">
        <AppCheckbox
          :model-value="allTicked"
          :ariaLabel="messages.selectAll"
          data-test-id="bulk-export-select-all"
          @update:model-value="tickAll"
        />
        <span class="flex-1">{{ messages.selectAll }}</span>
        <span class="text-2xs text-muted tabular-nums">{{ messages.fileCount(files) }}</span>
      </label>
      <ul :aria-label="messages.layers" class="max-h-80 overflow-y-auto py-1">
        <li v-for="layer in layers" :key="layer.nodeId">
          <label class="flex min-h-9 cursor-default items-center gap-2 text-xs text-surface">
            <AppCheckbox
              :model-value="ticked.has(layer.nodeId)"
              :ariaLabel="layer.name"
              @update:model-value="tick(layer.nodeId, $event)"
            />
            <component :is="icon(layer)" class="size-3.5 shrink-0 text-muted" aria-hidden="true" />
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate">{{ layer.name }}</span>
              <span class="truncate text-2xs text-muted">{{ details(layer) }}</span>
            </span>
          </label>
        </li>
      </ul>
      <p v-if="failure" role="alert" class="mt-2 text-2xs text-error">{{ failure }}</p>
    </div>

    <template #footer>
      <AppDialogCancel />
      <AppButton
        color="primary"
        variant="solid"
        :disabled="exporting || files === 0"
        data-test-id="bulk-export-confirm"
        @click="exportTicked"
      >
        {{ exporting ? messages.exporting : messages.exportFiles(files) }}
      </AppButton>
    </template>
  </AppDialog>
</template>
