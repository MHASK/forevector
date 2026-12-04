<script setup lang="ts">
import HairlineDrawing from '../HairlineDrawing.vue'

/** Forevector: an open comment pin on a frame corner, its caret in the accent. */
</script>

<template>
  <HairlineDrawing>
    <path data-line="faint" d="M16.5 104V40.5H130" />
    <text x="16.5" y="35">Hero</text>
    <path data-line="faint" d="M28.5 54.5h36M28.5 61.5h52M28.5 67.5h44" />
    <path data-line="strong" d="M92 60.5v-12a12 12 0 1 1 12 12z" />
    <path data-line="accent" d="M100.5 43.5v10" />
    <path data-line="guide" d="M120 46h22M120 52h15" />
  </HairlineDrawing>
</template>
