<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { gitSessionOf } from '@/app/forevector/git/registry'
import Tip from '@/components/ui/overlay/Tip.vue'
import { sidebar } from '@/theme/forevector/left-pane'

const store = useEditorStore()
const t = useMessages('work/git')

const session = computed(() => gitSessionOf(store))
const repo = computed(() => session.value?.repo.value ?? null)
const place = computed(() => {
  const info = repo.value
  if (!info) return null
  return t.value.place({ repo: info.name, branch: info.branch ?? t.value.detached })
})
const changedOnDisk = computed(() => session.value?.outside.pending.value ?? false)
const uncommitted = computed(() => session.value?.committed.value === false)

function reload() {
  session.value?.outside.reload().catch((error: unknown) => {
    console.warn('[Git] Reloading the file failed:', error)
  })
}
</script>

<template>
  <!--
    Forevector: where a file kept in a git folder is, in one quiet line: "brand-site · main",
    then "Not committed" while the folder differs from its last commit, or "Changed on disk ·
    Reload" when the folder changed and the tab kept what it shows.
  -->
  <div
    v-if="session && place"
    data-test-id="fv-file-git"
    :class="sidebar.headerDetail"
    aria-live="polite"
  >
    <Tip :label="t.placeTitle({ dir: session.dir })" lazy as-child>
      <span class="truncate">{{ place }}</span>
    </Tip>
    <template v-if="changedOnDisk">
      <span class="shrink-0" data-test-id="fv-file-git-changed">{{ t.changedOnDisk }} ·</span>
      <button
        type="button"
        data-test-id="fv-file-git-reload"
        class="shrink-0 text-sidebar-fg hover:underline"
        @click="reload"
      >
        {{ t.reload }}
      </button>
    </template>
    <span v-else-if="uncommitted" class="shrink-0">{{ t.uncommitted }}</span>
  </div>
</template>
