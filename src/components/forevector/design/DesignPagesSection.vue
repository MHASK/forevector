<script setup lang="ts">
/**
 * The Design editor's pages above its layers, drawn by the pane's shared page list (PanePages,
 * also /canvas's) with the document's pages: a page named like a divider draws as a line, and a
 * new page is named in place, as in Figma.
 */
import { computed, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { isPageDivider, usePageList } from '@open-pencil/vue/primitives/PageList'

import { useEditorStore } from '@/app/editor/active-store'
import { copyNodeLink } from '@/app/forevector/editing/link'
import { PAGE_DIVIDER_NAME } from '@/app/forevector/editing/pages'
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

const pageMessages = useMessages('pages')

/** Duplicate page, as in Figma: "Copy of" the page, below it, opened. */
function duplicate(id: string) {
  const name = editor.graph.getNode(id)?.name ?? ''
  void editor.duplicatePage(id, pageMessages.value.copyOfPage({ name }))
}

const store = useEditorStore()

/** Copy link to a page, in the format a layer's takes; opening it opens the page. */
function copyLink(id: string) {
  void copyNodeLink(store, id)
}

/** Add divider: an empty page named like a divider under the row, the page shown kept. */
function addDivider(id: string) {
  const index = editor.graph.getPages().findIndex((page) => page.id === id)
  if (index === -1) return
  const divider = editor.graph.addPage(PAGE_DIVIDER_NAME)
  editor.movePage(divider.id, index + 1)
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
    duplicable
    linkable
    dividable
    @open="switchPage"
    @add="newPage"
    @rename="renamePage"
    @remove="deletePage"
    @move="move"
    @duplicate="duplicate"
    @copy-link="copyLink"
    @add-divider="addDivider"
  />
</template>
