<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { CHAT_COMPOSER_KEYS } from '@/components/chat/composer/keys'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import Tip from '@/components/ui/overlay/Tip.vue'
import composerTheme from '@/theme/forevector/chat/composer'

/**
 * Forevector: the composer's ＋, Aura's `ComposerAddMenu` (aura-shell
 * `components/ui/composer-tools.tsx` 172-268): a ghost 24px button that opens, above it and to its
 * end, what can go with a message: the selected layers as mentions, and images (⌘U). The chosen
 * row runs once the menu has closed, so focus lands where that row puts it rather than back on
 * the ＋.
 */
const {
  disabled = false,
  canMention = false,
  canAttach = false
} = defineProps<{
  disabled?: boolean
  canMention?: boolean
  canAttach?: boolean
}>()
const emit = defineEmits<{ mention: []; attach: [] }>()

const t = useMessages('ai/composer')
const ai = useMessages('ai')
const ui = tv(composerTheme)()
const menu = useMenuUI({ content: ui.menu(), item: ui.menuItem() })
const attachKeys = formatShortcut(CHAT_COMPOSER_KEYS.attach)

let pending: (() => void) | null = null

function choose(action: () => void): void {
  pending = action
}

function afterClose(event: Event): void {
  const action = pending
  pending = null
  if (!action) return
  event.preventDefault()
  requestAnimationFrame(action)
}
</script>

<template>
  <!-- The tooltip wraps the menu, so the menu's trigger attributes reach the button. -->
  <Tip :label="t.addContext">
    <AppDropdownMenuRoot :modal="false">
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          :class="ui.add()"
          :aria-label="t.addContext"
          :disabled="disabled"
          data-test-id="chat-composer-add"
        >
          <icon-lucide-plus aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          :class="menu.content"
          side="top"
          align="end"
          :side-offset="6"
          @close-auto-focus="afterClose"
        >
          <DropdownMenuItem
            :class="menu.item"
            :disabled="!canMention"
            data-command="chat-mention-selection"
            @select="choose(() => emit('mention'))"
          >
            <icon-lucide-mouse-pointer-2 :class="menu.icon" aria-hidden="true" />
            <span :class="ui.menuText()">{{ ai.mentionSelection }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menu.item"
            :disabled="!canAttach"
            data-command="chat-attach-images"
            @select="choose(() => emit('attach'))"
          >
            <icon-lucide-paperclip :class="menu.icon" aria-hidden="true" />
            <span :class="ui.menuText()">{{ t.addImages }}</span>
            <AppShortcutText v-if="attachKeys">{{ attachKeys }}</AppShortcutText>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
  </Tip>
</template>
