<script setup lang="ts">
/**
 * The selection header's last two buttons, as Figma UI3's: Create component, and More actions,
 * whose menu holds Use as mask, the boolean operations and Flatten
 * (research/figma-design-panel.md at the Forevector root).
 */
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed } from 'vue'

import { useEditorCommands } from '@open-pencil/vue/editor/commands'

import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'

const { getCommand, menuItem } = useEditorCommands()
const createComponent = getCommand('selection.createComponent')

const groups = computed(() => [
  [menuItem('selection.toggleMask')],
  [
    menuItem('selection.booleanUnion'),
    menuItem('selection.booleanSubtract'),
    menuItem('selection.booleanIntersect'),
    menuItem('selection.booleanExclude'),
    menuItem('selection.flatten')
  ]
])

const menuCls = useMenuUI({ content: 'min-w-48' })
</script>

<template>
  <IconButton
    :label="createComponent.label"
    :disabled="!createComponent.enabled.value"
    data-test-id="fv-create-component"
    @click="createComponent.run()"
  >
    <icon-lucide-component class="size-3.5" />
  </IconButton>
  <AppDropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <IconButton :label="fvMessages.design.moreActions" data-test-id="fv-selection-more">
        <icon-lucide-ellipsis class="size-3.5" />
      </IconButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="end" side="bottom" :side-offset="4" :class="menuCls.content">
        <template v-for="(group, index) in groups" :key="index">
          <DropdownMenuSeparator v-if="index > 0" :class="menuCls.separator" />
          <DropdownMenuItem
            v-for="item in group"
            :key="item.id"
            :class="menuCls.item"
            :disabled="item.disabled"
            @select="item.action?.()"
          >
            <span class="flex-1">{{ item.label }}</span>
            <AppShortcutText v-if="item.shortcut">{{ item.shortcut }}</AppShortcutText>
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
