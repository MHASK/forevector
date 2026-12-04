<script setup lang="ts">
import HairlineDrawing from '../HairlineDrawing.vue'

/** Forevector: two machines and the broken link between them. */
defineProps<{ you: string; peer: string }>()
</script>

<template>
  <HairlineDrawing>
    <path d="M30.5 33a8.5 8.5 0 0 1 12 0M27 29.5a13.5 13.5 0 0 1 19 0" />
    <path data-line="dashed" d="M117.5 33a8.5 8.5 0 0 1 12 0M114 29.5a13.5 13.5 0 0 1 19 0" />
    <rect data-line="strong" x="16.5" y="40.5" width="40" height="27" rx="2" /><rect
      data-line="faint"
      x="19.5"
      y="43.5"
      width="34"
      height="21"
    />
    <path data-line="strong" d="M10.5 68h52l4 5h-60z" />
    <rect data-line="faint" x="24.5" y="47.5" width="16" height="11" />
    <path data-line="strong" d="M44 50v8l2-2 1.4 3.3 1.1-.5-1.4-3.1h2.6z" />
    <rect x="103.5" y="40.5" width="40" height="27" rx="2" /><rect
      data-line="faint"
      x="106.5"
      y="43.5"
      width="34"
      height="21"
    />
    <path d="M97.5 68h52l4 5h-60z" />
    <rect data-line="dashed" x="111.5" y="47.5" width="16" height="11" />
    <path data-line="guide" d="M58 56.5h15M86 56.5h16" />
    <circle data-line="strong" cx="79.5" cy="56.5" r="6" /><path
      data-line="strong"
      d="M77 54l5 5M82 54l-5 5"
    />
    <text x="27" y="86">{{ you }}</text
    ><text x="113" y="86">{{ peer }}</text>
  </HairlineDrawing>
</template>
