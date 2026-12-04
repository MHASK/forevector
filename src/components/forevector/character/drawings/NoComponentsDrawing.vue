<script setup lang="ts">
import HairlineDrawing from '../HairlineDrawing.vue'

/** Forevector: a rubber stamp and its prints: one main, the copies still to come. */
</script>

<template>
  <HairlineDrawing>
    <circle data-line="strong" cx="80" cy="13" r="5.5" />
    <path data-line="strong" d="M77 18.5v8M83 18.5v8" />
    <rect data-line="strong" x="66.5" y="26.5" width="27" height="8" rx="2" />
    <rect data-line="strong" x="68.5" y="34.5" width="23" height="4" rx="1" />
    <path data-line="guide" d="M80 44v10M62 46l-17 12M98 46l17 12" />
    <rect data-line="strong" x="65.5" y="62.5" width="30" height="30" rx="2" /><circle
      data-line="strong"
      cx="75"
      cy="72.5"
      r="4.5"
    /><path data-line="strong" d="M70.5 84.5h20M82.5 71.5h8" />
    <rect data-line="dashed" x="20.5" y="62.5" width="30" height="30" rx="2" /><circle
      data-line="dashed"
      cx="30"
      cy="72.5"
      r="4.5"
    /><path data-line="dashed" d="M25.5 84.5h20M37.5 71.5h8" />
    <rect data-line="dashed" x="110.5" y="62.5" width="30" height="30" rx="2" /><circle
      data-line="dashed"
      cx="120"
      cy="72.5"
      r="4.5"
    /><path data-line="dashed" d="M115.5 84.5h20M127.5 71.5h8" />
  </HairlineDrawing>
</template>
