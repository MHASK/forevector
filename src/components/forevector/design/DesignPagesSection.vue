<script setup lang="ts">
/**
 * The Design editor's pages above its layers, drawn by the pane's shared page list (PanePages,
 * also /canvas's) with the document's pages: a page named like a divider draws as a line, and a
 * new page is named in place, as in Figma.
 */
import { computed, useTemplateRef } from 'vue'

import { isPageDivider, usePageList } from '@open-pencil/vue/primitives/PageList'

import {
  DESIGN_PAGES_HEIGHT,
  designPagesCollapsed,
  designPagesHeight
} from '@/app/forevector/workspace'
import PanePages from '@/components/forevector/PanePages.vue'

const { editor, pages, currentPageId, switchPage, addPage, renamePage, deletePage, movePage } =
  usePageList()
const list = useTemplateRef<InstanceType<typeof PanePages>>('list')
const items = computed(() =>
  pages.value.map((page) => ({ id: page.id, title: page.name, divider: isPageDivider(page) }))
)

function newPage() {
  void list.value?.startRename(addPage())
}

/** The list says where among the pages as they were; the document wants the page's new index. */
function move(id: string, index: number) {
  const from = editor.graph.getPages().findIndex((page) => page.id === id)
  if (from === -1) return
  movePage(id, from < index ? index - 1 : index)
}
</script>

<template>
  <PanePages
    ref="list"
    v-model:height="designPagesHeight"
    v-model:collapsed="designPagesCollapsed"
    :pages="items"
    :current-id="currentPageId"
    :min-height="DESIGN_PAGES_HEIGHT.min"
    @open="switchPage"
    @add="newPage"
    @rename="renamePage"
    @remove="deletePage"
    @move="move"
  />
</template>
