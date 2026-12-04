<script setup lang="ts">
/**
 * The copy button of the Export section: a copy icon with a chevron whose menu holds the Copy as
 * formats of the canvas menu, the picture (PNG, SVG, text) and the code (CSS, Tailwind, React,
 * Vue, HTML, JSX), built by the same entries so both copy alike, then Export as HTML project,
 * the selection as a page with its files in a zip. It shows while layers are selected.
 */
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed } from 'vue'

import { useSelectionState } from '@open-pencil/vue/editor/selection-state'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { createCanvasMenuActions } from '@/app/editor/canvas/menu/actions'
import { copyAsEntries } from '@/app/editor/canvas/menu/context'
import { exportHTMLProject } from '@/app/forevector/export/html-project'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'

const store = useEditorStore()
const { editor, selectedIds, hasSelection } = useSelectionState()
const t = useMessages('menu')
const actions = createCanvasMenuActions(store, selectedIds)

// The picture and the code; the ids stay in the canvas menu.
const entries = computed(() => copyAsEntries({ editor, actions, labels: t.value }, 2))

const menuCls = useMenuUI({ content: 'min-w-44' })

function exportProject() {
  void exportHTMLProject(store)
}
</script>

<template>
  <AppDropdownMenuRoot v-if="hasSelection">
    <DropdownMenuTrigger as-child>
      <IconButton :label="t.copyAs" menu data-test-id="export-copy-as">
        <icon-lucide-copy class="size-3.5" />
      </IconButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="end" side="bottom" :side-offset="4" :class="menuCls.content">
        <template v-for="(entry, index) in entries" :key="index">
          <DropdownMenuSeparator v-if="entry.separator" :class="menuCls.separator" />
          <DropdownMenuItem
            v-else
            :data-test-id="entry.testId ? `export-${entry.testId}` : undefined"
            :class="[menuCls.item, 'justify-between']"
            @select="entry.action?.()"
          >
            <span class="min-w-0 flex-1 truncate">{{ entry.label }}</span>
            <AppShortcutText v-if="entry.shortcut">{{ entry.shortcut }}</AppShortcutText>
          </DropdownMenuItem>
        </template>
        <DropdownMenuSeparator :class="menuCls.separator" />
        <DropdownMenuItem
          data-test-id="export-html-project"
          :class="menuCls.item"
          @select="exportProject"
        >
          <span class="min-w-0 flex-1 truncate">{{ t.exportAsHTMLProject }}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
