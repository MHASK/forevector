<script setup lang="ts">
/**
 * The selection header's last two buttons, as Figma UI3's: Create component, and More actions,
 * whose menu holds Use as mask, the boolean operations and Flatten
 * (research/figma-design-panel.md at the Forevector root). On an instance, or a layer inside one,
 * the menu starts with Figma's Reset submenu (Reset all changes, then each edited property) and
 * Push changes to main component.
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
import { computed, shallowRef } from 'vue'

import type { OverrideProperty } from '@open-pencil/core'
import { useEditorCommands } from '@open-pencil/vue/editor/commands'
import { useSelectionState } from '@open-pencil/vue/editor/selection-state'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { RESET_LABELS } from '@/app/forevector/instances/reset'
import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'

const store = useEditorStore()
const { selectedNode } = useSelectionState()
const { getCommand, menuItem } = useEditorCommands()
const createComponent = getCommand('selection.createComponent')
const resetAll = getCommand('selection.resetAllOverrides')
const push = getCommand('selection.pushOverridesToMain')
const instances = useMessages('panels/instances')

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

// What the selected layer can reset, read as the menu opens rather than on every edit.
const resettable = shallowRef<OverrideProperty[]>([])
const canResetAll = shallowRef(false)
const canPush = shallowRef(false)
function updateOpen(open: boolean) {
  if (!open) return
  const node = selectedNode.value
  resettable.value = node ? store.getOverriddenProperties(node.id) : []
  canResetAll.value = resetAll.enabled.value
  canPush.value = push.enabled.value
}

function reset(property: OverrideProperty) {
  const node = selectedNode.value
  if (node) store.resetInstanceOverrides([node.id], property)
}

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
  <AppDropdownMenuRoot @update:open="updateOpen">
    <DropdownMenuTrigger as-child>
      <IconButton :label="fvMessages.design.moreActions" data-test-id="fv-selection-more">
        <icon-lucide-ellipsis class="size-3.5" />
      </IconButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="end" side="bottom" :side-offset="4" :class="menuCls.content">
        <template v-if="canResetAll || canPush">
          <DropdownMenuSub v-if="canResetAll">
            <DropdownMenuSubTrigger
              data-test-id="instance-reset"
              :class="[menuCls.subTrigger, 'justify-between']"
            >
              {{ instances.reset }}
              <icon-lucide-chevron-right data-direction="reading" :class="menuCls.icon" />
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent :side-offset="4" :class="menuCls.content">
                <DropdownMenuItem
                  data-test-id="instance-reset-all"
                  :class="menuCls.item"
                  @select="resetAll.run()"
                >
                  {{ resetAll.label }}
                </DropdownMenuItem>
                <template v-if="resettable.length > 0">
                  <DropdownMenuSeparator :class="menuCls.separator" />
                  <DropdownMenuItem
                    v-for="property in resettable"
                    :key="property"
                    :data-test-id="`instance-reset-${property}`"
                    :class="menuCls.item"
                    @select="reset(property)"
                  >
                    {{ instances[RESET_LABELS[property]] }}
                  </DropdownMenuItem>
                </template>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          <DropdownMenuItem
            v-if="canPush"
            data-test-id="instance-push"
            :class="menuCls.item"
            @select="push.run()"
          >
            {{ push.label }}
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menuCls.separator" />
        </template>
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
