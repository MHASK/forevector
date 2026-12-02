<script setup lang="ts">
/**
 * The main menu behind the logo at the top of the nav rail, as in Figma UI3: Back to files, then
 * the app's menus (File, Edit, View, Object, …) as submenus, then Settings. It takes the place of
 * the menu bar the panel used to carry. It drops below the logo, 4 under it, and each submenu
 * opens 4 beside its row with its first item level with that row (research/figma-overlays.md).
 */
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from 'reka-ui'
import { shallowRef } from 'vue'
import IconChevronRight from '~icons/lucide/chevron-right'

import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

import { fvMessages as t } from '@/app/forevector/messages'
import { openSettingsDialog } from '@/app/settings/dialog'
import { useAppMenu } from '@/app/shell/menu/app-menu'
import { runMenuAction } from '@/app/shell/menu/entry'
import { resolvedAppTheme } from '@/app/shell/theme'
import { showNewTab } from '@/app/tabs/state'
import BrandMark from '@/components/brand/BrandMark.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

import MainMenuEntries from './MainMenuEntries.vue'

const { topMenus } = useAppMenu()
const menuCls = useMenuUI()
const mainCls = useMenuUI({ content: 'min-w-48' })
const subCls = useMenuUI({ content: 'min-w-48' })

/**
 * A chosen command runs once the menu has closed and given focus back, as a native menu's does;
 * run sooner, a popover it opens would take that returning focus as focus outside and close.
 */
const chosen = shallowRef<(() => void) | null>(null)
function choose(entry: MenuEntry) {
  chosen.value = () => runMenuAction(entry)
}
function runChosen() {
  const run = chosen.value
  chosen.value = null
  run?.()
}
</script>

<template>
  <AppDropdownMenuRoot>
    <DropdownMenuTrigger
      data-test-id="fv-main-menu"
      :aria-label="t.mainMenu"
      class="flex size-8 cursor-pointer items-center justify-center rounded-[0.3125rem] text-surface outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-panel-focus data-[state=open]:bg-hover"
    >
      <BrandMark variant="mark" :appearance="resolvedAppTheme" decorative class="size-6" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        side="bottom"
        align="start"
        :side-offset="4"
        :class="mainCls.content"
        @close-auto-focus="runChosen"
      >
        <MenuScrollArea>
          <DropdownMenuItem :class="menuCls.item" @select="chosen = showNewTab">
            <span class="flex-1">{{ t.backToFiles }}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menuCls.separator" />
          <DropdownMenuSub v-for="group in topMenus" :key="group.label">
            <DropdownMenuSubTrigger :class="menuCls.subTrigger">
              <span class="flex-1">{{ group.label }}</span>
              <IconChevronRight data-direction="reading" class="size-3 text-surface" />
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent :side-offset="4" :align-offset="-8" :class="subCls.content">
                <MenuScrollArea>
                  <MainMenuEntries :entries="group.items" @choose="choose" />
                </MenuScrollArea>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          <DropdownMenuSeparator :class="menuCls.separator" />
          <DropdownMenuItem :class="menuCls.item" @select="chosen = () => openSettingsDialog()">
            <span class="flex-1">{{ t.settings }}</span>
          </DropdownMenuItem>
        </MenuScrollArea>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
