<script setup lang="ts">
/**
 * A style's editor beside the Local styles list, opened from a row as Figma's "Edit style" is:
 * the picker's header and the same editor, next to the row it was opened from.
 */
import { PopoverClose, PopoverContent, PopoverPortal } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { SharedStyleKind } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import IconButton from '@/components/ui/button/IconButton.vue'
import { useInlineSide } from '@/components/ui/direction/inline-side'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import pickerTheme from '@/theme/select/picker'

import { useStyleKindMessages } from './kind-messages'
import StyleEditorPanel from './StyleEditorPanel.vue'

const {
  styleId,
  kind,
  reference,
  focusName = false
} = defineProps<{
  styleId: string | null
  kind: SharedStyleKind
  /** The row the editor opens beside. */
  reference: HTMLElement | null
  focusName?: boolean
}>()
const open = defineModel<boolean>('open', { default: false })
const common = useMessages('common')
const titles = useStyleKindMessages()
const side = useInlineSide('start')
const cls = tv(pickerTheme)({ density: 'compact', layout: 'list' })
const title = computed(() => titles.value[kind].edit)
</script>

<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverPortal>
      <PopoverContent
        v-if="styleId && reference"
        :reference="reference"
        :side="side"
        align="start"
        :side-offset="8"
        :collision-padding="8"
        :aria-label="title"
        :class="cls.content({ class: 'w-76 max-h-160' })"
        data-test-id="fv-style-editor-popover"
        @open-auto-focus.prevent
      >
        <div :class="cls.header()">
          <h3 :class="cls.title()">{{ title }}</h3>
          <PopoverClose as-child>
            <IconButton :label="common.close">
              <icon-lucide-x class="size-3.5" />
            </IconButton>
          </PopoverClose>
        </div>
        <div :class="cls.setup()">
          <StyleEditorPanel :key="styleId" :style-id="styleId" :focus-name="focusName" />
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
