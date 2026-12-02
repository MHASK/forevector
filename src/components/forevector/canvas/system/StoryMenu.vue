<script setup lang="ts">
/**
 * A toolbar menu over the story, as Storybook's: an icon button (or, with a text, a button naming
 * the value picked, tinted blue) that opens a list to pick from.
 */
import { shallowRef } from 'vue'

import Tip from '@/components/ui/overlay/Tip.vue'

import PanelPopover from '../fields/PanelPopover.vue'
import { SB_TOOL, sbTint } from './story-ui'

const {
  label,
  items,
  active = false,
  text = ''
} = defineProps<{
  label: string
  items: { value: string; label: string; swatch?: string }[]
  active?: boolean
  /** Shown beside the icon, as a toolbar global shows its value. */
  text?: string
}>()
const model = defineModel<string>({ required: true })

const open = shallowRef(false)
const anchor = shallowRef<HTMLElement | null>(null)
function toggle(event: MouseEvent) {
  anchor.value = event.currentTarget as HTMLElement
  open.value = !open.value
}
function pick(value: string) {
  model.value = value
  open.value = false
}
</script>

<template>
  <Tip :label="label">
    <button
      type="button"
      :class="
        text
          ? 'flex h-7 shrink-0 items-center gap-1.5 rounded-[0.25rem] bg-[rgba(71,157,255,0.07)] px-2 text-[0.8125rem] font-bold text-[#479DFF]'
          : [SB_TOOL, sbTint(active || open)]
      "
      :aria-label="label"
      :aria-expanded="open"
      aria-haspopup="menu"
      @click="toggle"
    >
      <slot />
      <span v-if="text">{{ text }}</span>
    </button>
  </Tip>
  <PanelPopover v-model:open="open" :anchor="anchor" :width="180">
    <div role="menu" :aria-label="label">
      <button
        v-for="item in items"
        :key="item.value"
        type="button"
        role="menuitemradio"
        :aria-checked="model === item.value"
        class="flex h-8 w-full items-center gap-2 px-2.5 text-start text-[0.8125rem] hover:bg-[#233952]"
        :class="model === item.value ? 'font-bold text-[#479DFF]' : 'text-[#C9CCCF]'"
        @click="pick(item.value)"
      >
        <span
          v-if="item.swatch !== undefined"
          class="size-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.2)]"
          :style="{ background: item.swatch || 'transparent' }"
        />
        <span class="flex-1 truncate">{{ item.label }}</span>
      </button>
    </div>
  </PanelPopover>
</template>
