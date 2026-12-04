<script setup lang="ts">
import HairlineDrawing from '../HairlineDrawing.vue'

/** Forevector: a fan of swatches and a type specimen with its guides. */
</script>

<template>
  <HairlineDrawing>
    <g transform="rotate(-48 50 92)"
      ><rect data-line="opaque faint" x="39.5" y="28.5" width="21" height="64" rx="3" /><path
        data-line="faint"
        d="M39.5 72.5h21"
    /></g>
    <g transform="rotate(-32 50 92)"
      ><rect data-line="opaque" x="39.5" y="28.5" width="21" height="64" rx="3" /><path
        data-line="faint"
        d="M39.5 72.5h21"
    /></g>
    <g transform="rotate(-16 50 92)"
      ><rect data-line="opaque" x="39.5" y="28.5" width="21" height="64" rx="3" /><path
        data-line="faint"
        d="M39.5 72.5h21"
    /></g>
    <rect data-line="opaque strong" x="39.5" y="28.5" width="21" height="64" rx="3" /><path
      data-line="faint"
      d="M39.5 72.5h21"
    />
    <circle data-line="strong" cx="50" cy="86" r="2" />
    <path data-line="guide" d="M86 70.5h66M86 46.5h66M86 37.5h66" />
    <text data-line="specimen" x="90" y="70">Aa</text>
    <text x="90" y="84">Display 46</text>
  </HairlineDrawing>
</template>
