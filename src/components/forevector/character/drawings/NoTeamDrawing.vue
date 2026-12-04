<script setup lang="ts">
import HairlineDrawing from '../HairlineDrawing.vue'

/**
 * Forevector: your cursor in a file, and a dashed seat waiting for the next person. `file` names
 * the file's frame and `you` labels your cursor.
 */
const { file = 'Landing page', you = 'you' } = defineProps<{ file?: string; you?: string }>()
</script>

<template>
  <HairlineDrawing>
    <rect data-line="faint" x="20.5" y="14.5" width="120" height="80" rx="2" />
    <text x="20.5" y="10">{{ file }}</text>
    <path data-line="faint" d="M30.5 26.5h40M30.5 33.5h60M30.5 39.5h52" />
    <path data-line="strong" d="M50 48v21l5.2-5.2 3.8 9 3-1.4-3.7-8.4h6.9z" />
    <rect data-line="strong" x="62.5" y="73.5" width="22" height="11" rx="2" /><text
      data-line="label"
      x="66"
      y="81.5"
      >{{ you }}</text
    >
    <path data-line="dashed" d="M104 38v21l5.2-5.2 3.8 9 3-1.4-3.7-8.4h6.9z" />
    <rect data-line="dashed" x="116.5" y="63.5" width="18" height="11" rx="2" /><path
      d="M125.5 66.5v5M123 69h5"
    />
    <path data-line="guide" d="M86 79c10 3 21 0 29-6" />
  </HairlineDrawing>
</template>
