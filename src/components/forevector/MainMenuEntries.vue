<script setup lang="ts">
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

import type { MenuEntry } from '@onnich/vue/editor/menu-model'
import { vTestId } from '@onnich/vue/testing'

import { menuRows } from '@/app/forevector/menus/rows'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

const { entries } = defineProps<{ entries: readonly MenuEntry[] }>()
const emit = defineEmits<{ choose: [entry: MenuEntry] }>()

const rows = computed(() => menuRows(entries))
const plainCls = useMenuUI({ separator: 'ms-2' })
const checkColumnCls = useMenuUI({ item: 'relative ps-6', subTrigger: 'ps-6' })
const subMenuCls = useMenuUI({ content: 'min-w-48' })
</script>

<template>
  <!--
    One menu of the app's menu model: its items, checkboxes, separators and submenus, a submenu
    rendering this component again. A menu with a checkbox keeps the 24px check column before every
    label (app/forevector/menus/rows.ts): each row starts its label at 24, the check sits at 4 in
    the column, and the group lines start with the labels, as they do at 8 in a menu without one.
  -->
  <template v-for="(row, i) in rows" :key="i">
    <DropdownMenuSeparator
      v-if="row.kind === 'separator'"
      :class="row.checkColumn ? checkColumnCls.separator : plainCls.separator"
    />
    <DropdownMenuSub v-else-if="row.kind === 'submenu'">
      <DropdownMenuSubTrigger
        v-test-id="row.entry.testId"
        :class="row.checkColumn ? checkColumnCls.subTrigger : plainCls.subTrigger"
        :disabled="row.entry.disabled"
      >
        <span class="flex-1">{{ row.entry.label }}</span>
        <IconChevronRight data-direction="reading" class="size-3" />
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent :side-offset="4" :align-offset="-8" :class="subMenuCls.content">
          <MenuScrollArea>
            <MainMenuEntries :entries="row.entry.sub ?? []" @choose="emit('choose', $event)" />
          </MenuScrollArea>
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
    <DropdownMenuCheckboxItem
      v-else-if="row.kind === 'checkbox'"
      v-test-id="row.entry.testId"
      :model-value="row.entry.checked"
      :class="checkColumnCls.item"
      :disabled="row.entry.disabled"
      @update:model-value="row.entry.onCheckedChange?.($event === true)"
    >
      <DropdownMenuItemIndicator class="absolute inset-s-1 flex size-4 items-center justify-center">
        <icon-lucide-check class="size-3.5" />
      </DropdownMenuItemIndicator>
      <span class="flex-1">{{ row.entry.label }}</span>
      <AppShortcutText v-if="row.entry.shortcut">{{ row.entry.shortcut }}</AppShortcutText>
    </DropdownMenuCheckboxItem>
    <DropdownMenuItem
      v-else
      v-test-id="row.entry.testId"
      :class="row.checkColumn ? checkColumnCls.item : plainCls.item"
      :disabled="row.entry.disabled"
      @select="emit('choose', row.entry)"
    >
      <span class="flex-1">{{ row.entry.label }}</span>
      <AppShortcutText v-if="row.entry.shortcut">{{ row.entry.shortcut }}</AppShortcutText>
    </DropdownMenuItem>
  </template>
</template>
