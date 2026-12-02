<script setup lang="ts">
/** The title of a left pane other than File (Brand, Checks), as the canvas's side panes head theirs. */
const { heading } = defineProps<{ heading: string }>()
</script>

<template>
  <div class="flex h-10 shrink-0 items-center gap-1 ps-4 pe-2">
    <h2 class="min-w-0 flex-1 truncate text-[0.8125rem] leading-4 font-semibold text-surface">
      {{ heading }}
    </h2>
    <slot name="actions" />
  </div>
</template>
