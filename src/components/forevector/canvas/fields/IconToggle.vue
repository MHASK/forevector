<script setup lang="ts">
/** A small icon button of the canvas panel, named by its tooltip; `pressed` makes it a toggle. */
import Tip from '@/components/ui/overlay/Tip.vue'

const { label, pressed = undefined } = defineProps<{ label: string; pressed?: boolean }>()
const emit = defineEmits<{ click: [] }>()
</script>

<template>
  <Tip :label="label">
    <button
      type="button"
      class="grid size-6 shrink-0 place-items-center rounded-[0.3125rem] text-white/80 hover:bg-white/[0.06] hover:text-white"
      :class="pressed && 'bg-white/[0.12] text-white'"
      :aria-label="label"
      :aria-pressed="pressed"
      @click="emit('click')"
    >
      <slot />
    </button>
  </Tip>
</template>
