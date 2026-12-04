<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, onMounted } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { outdatedInstances } from '@/app/forevector/versions/impacts/outdated'
import {
  componentKeys,
  fileUsages,
  filesUsing,
  loadFileUsages
} from '@/app/forevector/versions/impacts/used-in'
import { openTaskTarget } from '@/app/forevector/work/tasks/view/open'
import { useLibraryService } from '@/app/libraries'
import Tip from '@/components/ui/overlay/Tip.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import usedInTheme from '@/theme/forevector/versions/used-in'

/**
 * Forevector: the Design panel's two versions lines. A selected component lists where it is used
 * across the files this device has opened ("Used in": the count, then each file, which opens it);
 * a selected frame whose instances lag their library's latest says so in one muted line. Both read
 * caches, never the files themselves, so the panel stays as quick as it was.
 */
const t = useMessages('work/versions')
const ui = tv(usedInTheme)()
const editor = useEditorStore()
const libraries = useLibraryService()
onMounted(() => void loadFileUsages())

const selected = computed(() => {
  void editor.state.sceneVersion
  const ids = editor.state.selectedIds
  if (ids.size !== 1) return null
  const [id] = ids
  return id ? (editor.graph.getNode(id) ?? null) : null
})

const usedIn = computed(() => {
  const node = selected.value
  if (!node || (node.type !== 'COMPONENT' && node.type !== 'COMPONENT_SET')) return null
  const keys =
    node.type === 'COMPONENT_SET'
      ? node.childIds.flatMap((id) => {
          const variant = editor.graph.getNode(id)
          return variant ? componentKeys(variant) : []
        })
      : componentKeys(node)
  const files = filesUsing(fileUsages.value, keys)
  return { files, uses: files.reduce((sum, file) => sum + file.uses, 0) }
})

const outdated = computed(() => {
  const node = selected.value
  if (!node || (node.type !== 'FRAME' && node.type !== 'SECTION')) return 0
  return outdatedInstances(editor.graph, node.id, libraries.updates.value)
})
</script>

<template>
  <PanelSection v-if="usedIn" :label="t.usedIn" data-test-id="design-used-in">
    <template #actions>
      <span v-if="usedIn.files.length > 0" :class="ui.count()">
        {{ t.usedInFiles(usedIn.files.length) }} · {{ t.usedInUses(usedIn.uses) }}
      </span>
    </template>
    <p v-if="usedIn.files.length === 0" :class="ui.none()">{{ t.usedInNone }}</p>
    <div v-else :class="ui.files()" :aria-label="t.usedInHint">
      <button
        v-for="file in usedIn.files"
        :key="file.fileKey"
        type="button"
        :class="ui.file()"
        @click="openTaskTarget({ fileKey: file.fileKey, label: file.name })"
      >
        <icon-lucide-file :class="ui.fileIcon()" />
        <span :class="ui.fileName()">{{ file.name }}</span>
        <span :class="ui.fileUses()">{{ file.uses }}</span>
      </button>
    </div>
  </PanelSection>
  <Tip v-else-if="outdated > 0" :label="t.outdatedHint">
    <p :class="ui.outdated()" data-test-id="design-outdated-components">
      <icon-lucide-history />
      {{ t.outdatedComponents(outdated) }}
    </p>
  </Tip>
</template>
