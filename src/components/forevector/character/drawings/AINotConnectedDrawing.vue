<script setup lang="ts">
import { DINO_PATH } from '@/app/forevector/character/dino'

import HairlineDrawing from '../HairlineDrawing.vue'

/** Forevector: an unplugged cable, its loose end held by the dino. */
</script>

<template>
  <HairlineDrawing>
    <path data-line="faint" d="M8.5 100.5h144M36.5 18v82" />
    <rect x="36.5" y="44.5" width="10" height="24" rx="2" />
    <path d="M46.5 51.5h-3M46.5 61.5h-3" />
    <path data-line="guide" d="M28 56.5h86" />
    <path data-line="faint" d="M46.5 36v6M68.5 36v6M46.5 39.5h22" /><text x="50" y="33">gap</text>
    <rect data-line="strong" x="80.5" y="46.5" width="22" height="20" rx="3" />
    <path data-line="strong" d="M80.5 51.5h-12M80.5 61.5h-12" />
    <path data-line="faint" d="M87.5 50v13M91.5 50v13" />
    <path d="M102.5 56.5c12 0 15 12 18 21s9 16 16.5 15.7" />
    <g transform="translate(116 80) scale(.3)"><path data-line="strong" :d="DINO_PATH" /></g>
    <circle data-line="point" cx="140.6" cy="83.9" r=".9" />
  </HairlineDrawing>
</template>
