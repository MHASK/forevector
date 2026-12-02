<script setup lang="ts">
/**
 * The canvas's pages above its layers, drawn by the pane's shared page list (PanePages, also the
 * Design editor's), with the canvas's own pages: a new page is named in place, and every change is
 * a step to undo.
 */
import { computed, useTemplateRef } from 'vue'

import { PAGES_HEIGHT, pagesCollapsed, pagesHeight } from '@/app/forevector/canvas/layout'
import { addPage, deletePage, movePage, renamePage } from '@/app/forevector/canvas/project'
import { currentPage, editManifest, pageId, pages } from '@/app/forevector/canvas/state'
import PanePages from '@/components/forevector/PanePages.vue'

const list = useTemplateRef<InstanceType<typeof PanePages>>('list')
const items = computed(() => pages.value.map((page) => ({ id: page.id, title: page.title })))

/** As in Figma: the new page shows at once, its name ready to type. */
function newPage() {
  let id = ''
  editManifest((project) => (id = addPage(project).id))
  pageId.value = id
  void list.value?.startRename(id)
}

function removePage(id: string) {
  editManifest((project) => deletePage(project, id))
  if (pageId.value === id && !pages.value.some((page) => page.id === id)) {
    pageId.value = pages.value[0]?.id ?? 'page-1'
  }
}
</script>

<template>
  <PanePages
    ref="list"
    v-model:height="pagesHeight"
    v-model:collapsed="pagesCollapsed"
    :pages="items"
    :current-id="currentPage?.id ?? null"
    :min-height="PAGES_HEIGHT.min"
    @open="pageId = $event"
    @add="newPage"
    @rename="(id, title) => editManifest((project) => renamePage(project, id, title))"
    @remove="removePage"
    @move="(id, index) => editManifest((project) => movePage(project, id, index))"
  />
</template>
