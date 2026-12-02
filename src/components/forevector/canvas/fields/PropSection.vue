<script setup lang="ts">
/**
 * A section of the properties panel, measured from Figma UI3: a 40px header with its label (dimmed
 * while the section is empty, as Stroke and Effects are until one is added) and its buttons, then
 * its rows, 16px from the next section's rule.
 */
const { label, empty = false } = defineProps<{ label: string; empty?: boolean }>()
</script>

<template>
  <section class="border-t border-[#444]" :aria-label="label">
    <header class="flex h-10 items-center ps-4 pe-2">
      <h3
        class="min-w-0 flex-1 truncate text-[0.6875rem] leading-4 font-[550]"
        :class="empty ? 'text-white/70' : 'text-white'"
      >
        {{ label }}
      </h3>
      <div class="flex items-center"><slot name="actions" /></div>
    </header>
    <div v-if="$slots.default && !empty" class="-mt-1 flex flex-col gap-[0.4375rem] ps-4 pe-2 pb-4">
      <slot />
    </div>
  </section>
</template>
