<script setup lang="ts">
/**
 * One level of the main menu: its items, checkboxes, separators and submenus. A submenu renders
 * this component again, which Vue resolves by the file's own name.
 */
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from 'reka-ui'
import { computed } from 'vue'
import IconChevronRight from '~icons/lucide/chevron-right'

import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

import {
  hasMenuSubItems,
  isMenuCheckbox,
  isMenuSeparator,
  menuChecked,
  menuDisabled,
  menuLabel,
  menuShortcut,
  menuSubItems,
  updateMenuChecked
} from '@/app/shell/menu/entry'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

const { entries } = defineProps<{ entries: readonly MenuEntry[] }>()
const emit = defineEmits<{ choose: [entry: MenuEntry] }>()

const menuCls = useMenuUI()
const subMenuCls = useMenuUI({ content: 'min-w-48' })
/**
 * Forevector: a level with checkboxes keeps Figma's 24px check column before every label, so
 * checked, unchecked, and plain rows line up (research/figma-overlays.md).
 */
const checks = computed(() => entries.some(isMenuCheckbox))
const checkCls = useMenuUI({ item: 'ps-1 gap-1' })
const indentedCls = useMenuUI({ item: 'ps-6', subTrigger: 'ps-6' })
</script>

<template>
  <template v-for="(item, i) in entries" :key="i">
    <DropdownMenuSeparator v-if="isMenuSeparator(item)" :class="menuCls.separator" />
    <DropdownMenuSub v-else-if="hasMenuSubItems(item)">
      <DropdownMenuSubTrigger
        :class="checks ? indentedCls.subTrigger : menuCls.subTrigger"
        :disabled="menuDisabled(item)"
      >
        <span class="flex-1">{{ menuLabel(item) }}</span>
        <IconChevronRight data-direction="reading" class="size-3 text-surface" />
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent :side-offset="4" :align-offset="-8" :class="subMenuCls.content">
          <MenuScrollArea>
            <MainMenuEntries :entries="menuSubItems(item)" @choose="emit('choose', $event)" />
          </MenuScrollArea>
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
    <DropdownMenuCheckboxItem
      v-else-if="isMenuCheckbox(item)"
      :model-value="menuChecked(item)"
      :class="checkCls.item"
      @update:model-value="updateMenuChecked(item, $event as boolean)"
    >
      <span class="flex size-4 shrink-0 items-center justify-center">
        <DropdownMenuItemIndicator class="flex text-surface">
          <icon-lucide-check class="size-3.5" />
        </DropdownMenuItemIndicator>
      </span>
      <span class="ms-1 flex-1">{{ menuLabel(item) }}</span>
    </DropdownMenuCheckboxItem>
    <DropdownMenuItem
      v-else
      :class="checks ? indentedCls.item : menuCls.item"
      :disabled="menuDisabled(item)"
      @select="emit('choose', item)"
    >
      <span class="flex-1">{{ menuLabel(item) }}</span>
      <AppShortcutText v-if="menuShortcut(item)">{{ menuShortcut(item) }}</AppShortcutText>
    </DropdownMenuItem>
  </template>
</template>
