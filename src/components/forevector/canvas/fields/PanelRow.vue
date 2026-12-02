<script setup lang="ts">
/** One labelled row of the canvas panel: the label column, then its controls. */
const { label } = defineProps<{ label: string }>()
</script>

<template>
  <div class="flex min-h-8 items-center gap-2 px-4">
    <span class="w-[5.25rem] shrink-0 truncate text-[0.6875rem] text-white/70">{{ label }}</span>
    <div class="flex min-w-0 flex-1 items-center gap-1.5"><slot /></div>
  </div>
</template>
