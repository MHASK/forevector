<script setup lang="ts">
/**
 * The header's Create component button for a selection of several layers, as Figma UI3's: its
 * options are one component around them all, one component for each, or a component set of the
 * selected components.
 */
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed } from 'vue'

import { useEditorCommands } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'

const { menuItem } = useEditorCommands()
const instances = useMessages('panels/instances')

const items = computed(() => [
  menuItem('selection.createComponent'),
  menuItem('selection.createMultipleComponents'),
  menuItem('selection.createComponentSet')
])

const menuCls = useMenuUI({ content: 'min-w-52' })
</script>

<template>
  <AppDropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <IconButton :label="instances.createComponentOptions" data-test-id="fv-create-components">
        <icon-lucide-component class="size-3.5" />
      </IconButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="end" side="bottom" :side-offset="4" :class="menuCls.content">
        <DropdownMenuItem
          v-for="item in items"
          :key="item.id"
          :data-test-id="item.id"
          :class="menuCls.item"
          :disabled="item.disabled"
          @select="item.action?.()"
        >
          <span class="flex-1">{{ item.label }}</span>
          <AppShortcutText v-if="item.shortcut">{{ item.shortcut }}</AppShortcutText>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
