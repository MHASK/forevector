<script setup lang="ts">
/**
 * One toolbar group with a flyout, as OpenPencil's `ToolFlyout` draws it (its theme, button and
 * menu parts), for the canvas's tools, which include the slice that OpenPencil's editor lacks.
 */
import {
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  ToolbarButton
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, type Component } from 'vue'
import IconChevronDown from '~icons/lucide/chevron-down'

import { useMessages } from '@open-pencil/vue/i18n'

import type { CanvasTool, CanvasToolGroup } from '@/app/forevector/canvas/tools'
import ToolButton from '@/components/toolbar/ToolButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { menu, useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import toolbarTheme from '@/theme/toolbar'

const { group, shown, active, icons, labels, shortcuts } = defineProps<{
  group: CanvasToolGroup
  /** The tool the group's button shows and picks. */
  shown: CanvasTool
  active: boolean
  icons: Readonly<Record<CanvasTool, Component>>
  labels: Readonly<Record<CanvasTool, string>>
  shortcuts: Readonly<Record<CanvasTool, string>>
}>()

const emit = defineEmits<{ select: [tool: CanvasTool] }>()

const editor = useMessages('editor')
const toolbar = tv(toolbarTheme)
const styles = computed(() => toolbar({ active, side: 'bottom' }))
const flyoutMenu = useMenuUI({ content: 'min-w-32' })
const itemClass = menu({ justify: 'start' }).item({ class: toolbar().flyoutItem() })
</script>

<template>
  <div :class="styles.flyoutGroup()">
    <ToolButton
      :icon="icons[shown]"
      :label="labels[shown]"
      :active="active"
      @click="emit('select', shown)"
    />
    <AppDropdownMenuRoot>
      <DropdownMenuTrigger as-child>
        <ToolbarButton
          :aria-label="editor.toolOptions({ tool: labels[group.key] })"
          :class="styles.flyoutTrigger()"
        >
          <IconChevronDown :class="styles.flyoutTriggerIcon()" />
        </ToolbarButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          side="top"
          :side-offset="8"
          align="start"
          :class="styles.flyoutContent({ class: flyoutMenu.content })"
        >
          <MenuScrollArea>
            <DropdownMenuRadioGroup :model-value="shown">
              <DropdownMenuRadioItem
                v-for="sub in group.flyout"
                :key="sub"
                :value="sub"
                :data-active="sub === shown || undefined"
                :class="itemClass"
                @select="emit('select', sub)"
              >
                <span :class="styles.flyoutItemIndicator()" aria-hidden="true">
                  <DropdownMenuItemIndicator>
                    <icon-lucide-check class="size-3.5" />
                  </DropdownMenuItemIndicator>
                </span>
                <component :is="icons[sub]" :class="styles.flyoutItemIcon()" />
                <span :class="styles.flyoutItemLabel()">{{ labels[sub] }}</span>
                <AppShortcutText v-if="shortcuts[sub]">{{ shortcuts[sub] }}</AppShortcutText>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </MenuScrollArea>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
  </div>
</template>
