<script setup lang="ts">
import { tv } from 'tailwind-variants'

import brandMarkTheme from '@/theme/brand'

import type { BrandMarkProps } from './types'

const brandMark = tv(brandMarkTheme)

const { variant = 'micro', decorative = false, class: className } = defineProps<BrandMarkProps>()
</script>

<!--
  The mark is drawn inline in the surrounding text color (the brand masters in
  `assets/brand`, through the `fv` icon collection), `micro` being its 16px hinted master; the app
  icon stays the sand tile image, for the places that show the app itself.
-->
<template>
  <img
    v-if="variant === 'app-icon'"
    src="/brand/app-icon.svg"
    :class="brandMark({ class: className })"
    :alt="decorative ? '' : 'Onnich'"
    width="16"
    height="16"
  />
  <icon-fv-brand-mark-micro
    v-else-if="variant === 'micro'"
    :class="brandMark({ class: className })"
    :role="decorative ? undefined : 'img'"
    :aria-label="decorative ? undefined : 'Onnich'"
    :aria-hidden="decorative ? 'true' : undefined"
  />
  <icon-fv-brand-mark
    v-else
    :class="brandMark({ class: className })"
    :role="decorative ? undefined : 'img'"
    :aria-label="decorative ? undefined : 'Onnich'"
    :aria-hidden="decorative ? 'true' : undefined"
  />
</template>
