<script setup lang="ts">
/**
 * The right panel's Styles section with nothing selected, as Figma UI3's: the file's local styles,
 * their rows reaching the panel's edges as Figma's tree does, and "+" in the header, which makes a
 * text, color, effect or layout guide style and opens it with its name ready to type.
 */
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { LISTED_STYLE_KINDS, useLocalStyles, type ListedStyleKind } from '@/app/forevector/styles'
import { freshStyleName } from '@/app/forevector/styles/authoring'
import { useStyleKindMessages } from '@/components/forevector/styles/kind-messages'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

import DesignStylesList from './DesignStylesList.vue'

const store = useEditorStore()
const groups = useLocalStyles()
const t = useMessages('panels/styles')
const titles = useStyleKindMessages()
const menu = useMenuUI({ content: 'w-52', item: 'justify-start gap-2' })
const list = useTemplateRef<InstanceType<typeof DesignStylesList>>('list')
const ui = { root: 'ps-0 pe-0 pb-2', header: 'ps-4 pe-2', body: 'pt-0' }

const kinds = computed(() =>
  LISTED_STYLE_KINDS.map((kind) => ({
    kind,
    label: {
      text: t.value.textStyle,
      fill: t.value.colorStyle,
      effect: t.value.effectStyle,
      grid: t.value.gridStyle
    }[kind]
  }))
)

function create(kind: ListedStyleKind) {
  const name = freshStyleName(store, kind, titles.value[kind].fresh)
  const id = store.createSharedStyle(kind, { name })
  if (id) void list.value?.openEditor(id, kind, true)
}
</script>

<template>
  <PanelSection
    :label="t.styles"
    :empty="groups.length === 0"
    :ui="ui"
    data-test-id="fv-styles-section"
  >
    <template #actions>
      <AppDropdownMenuRoot :modal="false">
        <DropdownMenuTrigger as-child>
          <IconButton :label="t.createStyle" data-test-id="fv-styles-create">
            <icon-lucide-plus class="size-3.5" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            align="end"
            :side-offset="4"
            :class="menu.content"
            data-test-id="fv-styles-create-menu"
            @close-auto-focus.prevent
          >
            <DropdownMenuItem
              v-for="entry in kinds"
              :key="entry.kind"
              :class="menu.item"
              :data-style-kind="entry.kind"
              @select="create(entry.kind)"
            >
              {{ entry.label }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
    </template>
    <DesignStylesList ref="list" :groups="groups" />
  </PanelSection>
</template>
