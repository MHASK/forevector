<script setup lang="ts">
import { tv } from 'tailwind-variants'

import Tip from '@/components/ui/overlay/Tip.vue'
import historyTheme from '@/theme/forevector/versions/history'
import { motionStyles } from '@/theme/motion/styles'

/**
 * Forevector: one entry on the version history's timeline, as Aura's trace timeline draws one: a
 * ring joined to the next entry, its title, and a muted line of who and when. An entry this device
 * did not keep is listed and cannot be opened.
 */
const {
  label,
  detail = [],
  active = false,
  absent = null,
  opening = false
} = defineProps<{
  label: string
  /** The muted parts after the title, as who and when. */
  detail?: readonly string[]
  active?: boolean
  /** Why it cannot be opened here, said in its line and in a tooltip. */
  absent?: { label: string; hint: string } | null
  opening?: boolean
}>()

const emit = defineEmits<{ pick: [] }>()
defineSlots<{ actions?(): unknown }>()

const ui = tv(historyTheme)
</script>

<template>
  <li :class="ui({ active }).item()" data-slot="history-entry">
    <button
      type="button"
      :class="ui({ active }).entry()"
      :disabled="absent !== null"
      :aria-current="active || undefined"
      @click="emit('pick')"
    >
      <span :class="ui({ active, absent: absent !== null }).marker()" aria-hidden="true" />
      <span :class="ui().entryText()">
        <span :class="ui({ absent: absent !== null }).entryTitle()">{{ label }}</span>
        <span :class="ui().entryDetail()">
          <icon-lucide-loader-2 v-if="opening" :class="motionStyles.spinner" aria-hidden="true" />
          <template v-for="(part, index) in detail" :key="index">
            <span v-if="index > 0" aria-hidden="true">·</span>
            <span class="truncate">{{ part }}</span>
          </template>
          <Tip v-if="absent" :label="absent.hint">
            <span>
              <span v-if="detail.length > 0" aria-hidden="true">· </span>{{ absent.label }}
            </span>
          </Tip>
        </span>
      </span>
    </button>
    <span v-if="$slots.actions" :class="ui({ active }).actions()"><slot name="actions" /></span>
  </li>
</template>
