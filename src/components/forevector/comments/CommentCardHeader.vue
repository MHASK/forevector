<script setup lang="ts">
import { DropdownMenuContent, DropdownMenuPortal, DropdownMenuTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import theme from '@/theme/forevector/comments/canvas'

const {
  resolvable = false,
  resolved = false,
  review = false
} = defineProps<{
  resolvable?: boolean
  resolved?: boolean
  review?: boolean
}>()

const emit = defineEmits<{ resolve: []; close: [] }>()

defineSlots<{ label?(): unknown; menu?(): unknown }>()

const text = useMessages('comments/canvas')
const ui = tv(theme)()
const menuCls = useMenuUI({ content: 'z-[110] min-w-40' })
</script>

<template>
  <!-- Forevector: a comment card's 32px header: an optional label, then Mark as resolved, the
       thread's actions and Close, 24px each at the end. -->
  <header :class="ui.header()" data-slot="comment-card-header">
    <div :class="ui.headerLabel()"><slot name="label" /></div>
    <IconButton
      v-if="resolvable"
      :label="resolved ? text.markUnresolved : text.markResolved"
      :class="ui.headerButton()"
      data-command="comment-resolve"
      @click="emit('resolve')"
    >
      <icon-lucide-circle-check :class="resolved ? ui.resolvedIcon() : ui.headerIcon()" />
    </IconButton>
    <AppDropdownMenuRoot v-if="$slots.menu" :modal="false">
      <DropdownMenuTrigger as-child>
        <IconButton
          :label="text.threadActions"
          :class="ui.headerButton()"
          :data-test-id="review ? 'review-more' : undefined"
          data-command="comment-actions"
        >
          <icon-lucide-ellipsis :class="ui.headerIcon()" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent :class="menuCls.content" align="end" :side-offset="4">
          <MenuScrollArea>
            <slot name="menu" />
          </MenuScrollArea>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
    <IconButton
      :label="text.closeComment"
      :class="ui.headerButton()"
      :data-test-id="review ? 'review-close' : undefined"
      data-command="comment-close"
      @click="emit('close')"
    >
      <icon-lucide-x :class="ui.closeIcon()" />
    </IconButton>
  </header>
</template>
