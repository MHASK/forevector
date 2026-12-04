<script setup lang="ts">
import HairlineDrawing from '../HairlineDrawing.vue'

/** Forevector: stacked artboards with the front one selected, and a pen: the first thing you will make. */
</script>

<template>
  <HairlineDrawing>
    <rect data-line="faint" x="60.5" y="12.5" width="72" height="50" rx="1" />
    <rect data-line="opaque" x="50.5" y="20.5" width="72" height="50" rx="1" />
    <rect data-line="opaque strong" x="40.5" y="28.5" width="72" height="50" rx="1" />
    <path data-line="faint" d="M48.5 38.5h26M48.5 45.5h44M48.5 51.5h36" />
    <rect data-line="faint" x="48.5" y="59.5" width="22" height="12" />
    <path data-line="guide" d="M48.5 59.5l22 12M70.5 59.5l-22 12" />
    <rect data-line="handle" x="39" y="27" width="3" height="3" /><rect
      data-line="handle"
      x="111"
      y="27"
      width="3"
      height="3"
    /><rect data-line="handle" x="39" y="77" width="3" height="3" /><rect
      data-line="handle"
      x="111"
      y="77"
      width="3"
      height="3"
    />
    <path data-line="guide" d="M40.5 92.5h72" /><path data-line="faint" d="M40.5 89v7M112.5 89v7" />
    <text x="67" y="104">1440</text>
    <g transform="rotate(-32 137 70)"
      ><path data-line="strong" d="M137 50l8 12-4 18h-8l-4-18z" /><path d="M137 50v20" /><circle
        cx="137"
        cy="72"
        r="2" /><path d="M133 80h8v6h-8z"
    /></g>
  </HairlineDrawing>
</template>
