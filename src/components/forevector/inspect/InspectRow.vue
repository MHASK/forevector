<script setup lang="ts">
import type { InspectToken } from '@/app/forevector/inspect/properties'

import InspectValue from './InspectValue.vue'

/**
 * A property in the Inspect tab: its name, its value to copy, a note beside it such as how the
 * layer sizes, and the variable it is bound to by its name and web code syntax, each copied on a
 * click as in Figma's Dev Mode.
 */
const { label, value, note, token } = defineProps<{
  label: string
  value: string
  note?: string
  token?: InspectToken
}>()
</script>

<template>
  <div data-test-id="inspect-row" class="flex min-h-6 min-w-0 items-start gap-2">
    <span class="w-24 shrink-0 truncate pt-1 text-2xs text-muted">{{ label }}</span>
    <div class="flex min-w-0 flex-1 flex-col">
      <div class="flex min-w-0 items-center gap-1.5">
        <InspectValue :value="value" />
        <span v-if="note" class="shrink-0 text-2xs text-muted">{{ note }}</span>
      </div>
      <div v-if="token" class="flex min-w-0 flex-wrap items-center gap-x-2">
        <InspectValue mono :value="token.name" />
        <InspectValue v-if="token.codeSyntax" mono :value="token.codeSyntax" />
      </div>
    </div>
  </div>
</template>
