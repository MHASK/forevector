<script setup lang="ts">
/** A titled section of the canvas panel, with an optional add button or a collapsed body. */
const {
  label,
  addable = false,
  collapsible = false
} = defineProps<{
  label: string
  addable?: boolean
  collapsible?: boolean
}>()
const emit = defineEmits<{ add: [] }>()
const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <section class="border-t border-[#444] pb-2">
    <header class="flex h-10 items-center pe-2 ps-4">
      <button
        v-if="collapsible"
        type="button"
        class="flex h-full flex-1 items-center justify-between pe-2 text-[0.6875rem] font-[550] text-white"
        :aria-expanded="open"
        @click="open = !open"
      >
        {{ label }}
        <icon-lucide-chevron-right
          data-direction="reading"
          class="size-3.5 text-white/60 transition-transform"
          :class="open && 'rotate-90'"
        />
      </button>
      <h3 v-else class="flex-1 text-[0.6875rem] font-[550] text-white">{{ label }}</h3>
      <button
        v-if="addable"
        type="button"
        class="grid size-6 place-items-center rounded-[0.3125rem] text-white/80 hover:bg-[#383838]"
        :aria-label="`Add ${label.toLowerCase()}`"
        @click="emit('add')"
      >
        <icon-lucide-plus class="size-3.5" />
      </button>
    </header>
    <div v-if="!collapsible || open"><slot /></div>
  </section>
</template>
