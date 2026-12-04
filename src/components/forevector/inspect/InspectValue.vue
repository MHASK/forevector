<script setup lang="ts">
import { refAutoReset, useClipboard } from '@vueuse/core'

import { focusStyles } from '@open-pencil/theme'
import { useMessages } from '@open-pencil/vue/i18n'

/**
 * A value in Dev Mode's Inspect tab, which copies itself on a click and says so in place for a
 * moment, as Figma's Inspect values do: its text, and a check while it is on the clipboard.
 */
const {
  value,
  copyText,
  mono = false,
  compact = false
} = defineProps<{
  value: string
  /** What the click copies, when it is not the text shown, such as a variable's code syntax. */
  copyText?: string
  /** Code, such as a variable's name, in the mono face. */
  mono?: boolean
  /** A number in the box model's diagram, as small as its text. */
  compact?: boolean
}>()

const inspect = useMessages('panels/inspect')
const common = useMessages('common')
const { copy } = useClipboard({ legacy: true })
const copied = refAutoReset(false, 1500)

async function copyValue() {
  try {
    await copy(copyText ?? value)
    copied.value = true
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <button
    type="button"
    data-test-id="inspect-value"
    :aria-label="copied ? common.copied : inspect.copyValue({ value: copyText ?? value })"
    :class="[
      'inline-flex min-w-0 max-w-full cursor-copy items-center gap-1 rounded text-start text-2xs text-surface tabular-nums hover:bg-hover',
      compact ? 'h-4 px-0.5' : '-mx-1 h-6 px-1',
      mono && 'font-mono',
      focusStyles.ring
    ]"
    @click="copyValue"
  >
    <span class="truncate">{{ value }}</span>
    <icon-lucide-check v-if="copied" class="size-3 shrink-0 text-muted" aria-hidden="true" />
  </button>
</template>
