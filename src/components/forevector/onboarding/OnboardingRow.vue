<script setup lang="ts">
import { onboarding } from './ui'

/**
 * Forevector: one row of Aura's setup lists (`.ui-cloud-agent-connections > button`): an icon, the
 * label, a muted note, then where it leads: on (`go`), out to the browser (`external`), done
 * (`done`), or nowhere (`none`). A row can't be pressed while `disabled`, and fades to half while
 * `blocked`, as one waiting on another row's sign-in does.
 */
const {
  label,
  end = 'go',
  disabled = false,
  blocked = false
} = defineProps<{
  label: string
  end?: 'go' | 'external' | 'done' | 'none'
  disabled?: boolean
  blocked?: boolean
}>()
const emit = defineEmits<{ click: [] }>()
const ui = onboarding()
</script>

<template>
  <button
    type="button"
    :class="ui.row()"
    :disabled="disabled || blocked"
    :data-blocked="blocked || undefined"
    @click="emit('click')"
  >
    <span :class="ui.rowInner()">
      <span v-if="$slots.icon" :class="ui.rowIcon()" aria-hidden="true"><slot name="icon" /></span>
      <span :class="ui.rowLabel()">{{ label }}</span>
      <small v-if="$slots.note" :class="ui.rowNote()"><slot name="note" /></small>
      <icon-lucide-arrow-right
        v-if="end === 'go'"
        :class="ui.rowEnd()"
        data-direction="reading"
        aria-hidden="true"
      />
      <icon-lucide-arrow-up-right
        v-else-if="end === 'external'"
        :class="ui.rowEnd()"
        data-direction="reading"
        aria-hidden="true"
      />
      <icon-lucide-check v-else-if="end === 'done'" :class="ui.rowEnd()" aria-hidden="true" />
    </span>
  </button>
</template>
