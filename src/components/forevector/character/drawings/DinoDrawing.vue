<script setup lang="ts">
import { DINO_ARM_PATH, DINO_PATH, DINO_SPIKES_LINE } from '@/app/forevector/character/dino'

import HairlineDrawing from '../HairlineDrawing.vue'

/** Forevector: the dino on the drawing board: the mark as a measured technical drawing, its eye the red point. */
</script>

<template>
  <HairlineDrawing>
    <circle data-line="guide" cx="111" cy="27" r="17" />
    <path data-line="faint" d="M12 85.5h136" />
    <path data-line="guide" d="M18.5 25v60M32 96.5h94" />
    <path data-line="faint" d="M15 25.5h7M15 85.5h7M32.5 93v7M126.5 93v7" />
    <text x="4" y="58">60</text><text x="73" y="108">94</text>
    <g transform="translate(30 18)"
      ><path data-line="strong" :d="DINO_PATH" /><path
        data-line="strong"
        :d="DINO_SPIKES_LINE" /><path data-line="strong" :d="DINO_ARM_PATH"
    /></g>
    <path data-line="faint" d="M105 31h14M112 24v14" />
    <circle data-line="point" cx="112" cy="31" r="1.6" />
  </HairlineDrawing>
</template>
