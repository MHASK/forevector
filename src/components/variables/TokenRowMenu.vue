<script setup lang="ts">
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from 'reka-ui'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { TOKEN_MOVE_KEYS, type TokenMove } from '@/app/forevector/variables/move'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

/**
 * Right-click actions for the selected tokens. The list selects the row under the pointer before
 * the menu opens, so every action applies to what is highlighted.
 */
const { groups, single, movable } = defineProps<{
  /** Groups the tokens can move into, as their paths. */
  groups: string[]
  /** One token is selected, so it can be renamed in place. */
  single: boolean
  /** Which of Move up, down, first and last would move the selection; the rest are greyed. */
  movable: Readonly<Record<TokenMove, boolean>>
}>()
const emit = defineEmits<{
  rename: []
  duplicate: []
  moveToGroup: [group: string]
  newGroup: []
  move: [move: TokenMove]
  remove: []
}>()

function moveKey(move: TokenMove) {
  return formatShortcut(TOKEN_MOVE_KEYS[move])
}

const variables = useMessages('variables/panel')
const pages = useMessages('pages')
const menu = useMenuUI({ content: 'w-52', item: 'justify-start gap-2' })
const dangerItem = useMenuUI({ item: 'justify-start gap-2 text-error' }).item
</script>

<template>
  <AppContextMenuRoot>
    <!-- Forevector: a wrapper of its own, not the list itself. As the list, the trigger's closed
         state marked it a closing menu, so the canvas took the list's keys (Delete, the Move
         keys) from it. -->
    <AppContextMenuTrigger as="div" class="contents">
      <slot />
    </AppContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent :class="menu.content" data-test-id="variables-row-menu">
        <MenuScrollArea>
          <ContextMenuItem v-if="single" :class="menu.item" @select="emit('rename')">
            <icon-lucide-pencil :class="menu.icon" />
            {{ pages.rename }}
          </ContextMenuItem>
          <ContextMenuItem
            :class="menu.item"
            data-test-id="variables-duplicate"
            @select="emit('duplicate')"
          >
            <icon-lucide-copy :class="menu.icon" />
            {{ variables.duplicate }}
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger :class="menu.subTrigger" data-test-id="variables-move-to-group">
              <icon-lucide-folder-input :class="menu.icon" />
              <span class="flex-1">{{ variables.moveToGroup }}</span>
              <icon-lucide-chevron-right data-direction="reading" :class="menu.icon" />
            </ContextMenuSubTrigger>
            <ContextMenuPortal>
              <ContextMenuSubContent :class="menu.content">
                <MenuScrollArea>
                  <ContextMenuItem :class="menu.item" @select="emit('moveToGroup', '')">
                    {{ variables.noGroup }}
                  </ContextMenuItem>
                  <ContextMenuItem
                    v-for="group in groups"
                    :key="group"
                    :class="menu.item"
                    @select="emit('moveToGroup', group)"
                  >
                    {{ group }}
                  </ContextMenuItem>
                  <ContextMenuSeparator :class="menu.separator" />
                  <ContextMenuItem
                    :class="menu.item"
                    data-test-id="variables-new-group"
                    @select="emit('newGroup')"
                  >
                    <icon-lucide-folder-plus :class="menu.icon" />
                    {{ variables.newGroup }}
                  </ContextMenuItem>
                </MenuScrollArea>
              </ContextMenuSubContent>
            </ContextMenuPortal>
          </ContextMenuSub>
          <!-- Forevector: the reference's Move up, down, first and last, with its keys
               (app/forevector/variables/move). -->
          <ContextMenuSeparator :class="menu.separator" />
          <ContextMenuItem
            :class="menu.item"
            :disabled="!movable.up"
            data-test-id="variables-move-up"
            @select="emit('move', 'up')"
          >
            <icon-lucide-arrow-up :class="menu.icon" />
            <span class="flex-1">{{ variables.moveUp }}</span>
            <AppShortcutText>{{ moveKey('up') }}</AppShortcutText>
          </ContextMenuItem>
          <ContextMenuItem
            :class="menu.item"
            :disabled="!movable.down"
            data-test-id="variables-move-down"
            @select="emit('move', 'down')"
          >
            <icon-lucide-arrow-down :class="menu.icon" />
            <span class="flex-1">{{ variables.moveDown }}</span>
            <AppShortcutText>{{ moveKey('down') }}</AppShortcutText>
          </ContextMenuItem>
          <ContextMenuItem
            :class="menu.item"
            :disabled="!movable.first"
            data-test-id="variables-move-first"
            @select="emit('move', 'first')"
          >
            <icon-lucide-arrow-up-to-line :class="menu.icon" />
            <span class="flex-1">{{ variables.moveFirst }}</span>
            <AppShortcutText>{{ moveKey('first') }}</AppShortcutText>
          </ContextMenuItem>
          <ContextMenuItem
            :class="menu.item"
            :disabled="!movable.last"
            data-test-id="variables-move-last"
            @select="emit('move', 'last')"
          >
            <icon-lucide-arrow-down-to-line :class="menu.icon" />
            <span class="flex-1">{{ variables.moveLast }}</span>
            <AppShortcutText>{{ moveKey('last') }}</AppShortcutText>
          </ContextMenuItem>
          <ContextMenuSeparator :class="menu.separator" />
          <ContextMenuItem
            :class="dangerItem"
            data-test-id="variables-delete-selected"
            @select="emit('remove')"
          >
            <icon-lucide-trash-2 :class="menu.icon" />
            {{ variables.deleteVariables }}
          </ContextMenuItem>
        </MenuScrollArea>
      </ContextMenuContent>
    </ContextMenuPortal>
  </AppContextMenuRoot>
</template>
