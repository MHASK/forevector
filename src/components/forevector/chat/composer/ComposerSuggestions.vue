<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { nextTick, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { markedRuns } from '@/app/forevector/chat/composer/marked'
import type { ComposerSuggestions } from '@/components/chat/composer/useChatEditor'
import composerTheme from '@/theme/forevector/chat/composer'

/**
 * Forevector: the composer's `@` and `/` list, Aura's (aura-shell `components/ui/composer.tsx`
 * 431-462, `composerSuggestions.tsx` `SuggestionRow`): a tab on the box's top edge whose rows are
 * one line each. A command reads "/ name  what it does", a mention "glyph name  where"; the
 * letters the typed text matched stay full strength and the rest dim. The keys stay in the field
 * (CodeMirror's completion), so the list takes no focus: moving the pointer selects a row and a
 * click picks it. The field names this list as the one it controls and its selected row as the
 * active one, so assistive technology follows the keys here.
 */
const { list, id } = defineProps<{
  list: ComposerSuggestions
  /** The list's ID, which the field's `aria-controls` names; rows are `<id>-<index>`. */
  id: string
}>()
const emit = defineEmits<{ select: [index: number]; pick: [index: number] }>()

const t = useMessages('ai/composer')
const ui = tv(composerTheme)()
const root = useTemplateRef<HTMLDivElement>('root')

/** A command's name is drawn without its `/`, which the row shows on its own. */
function nameOf(label: string): string {
  return list.sigil === '/' ? label.replace(/^\//, '') : label
}

// The row the keys move to stays in view as the list scrolls.
watch(
  () => list.selected,
  async (index) => {
    await nextTick()
    root.value?.querySelector(`[id="${id}-${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }
)
</script>

<template>
  <div
    ref="root"
    :id="id"
    :class="ui.suggestions()"
    role="listbox"
    :aria-label="list.sigil === '@' ? t.mentionSuggestions : t.commandSuggestions"
    data-test-id="chat-composer-suggestions"
  >
    <div
      v-for="(option, index) in list.options"
      :key="`${option.kind}:${option.label}:${option.detail ?? ''}:${index}`"
      :class="ui.suggestion()"
      :id="`${id}-${index}`"
      role="option"
      :aria-label="option.detail ? `${option.label} ${option.detail}` : option.label"
      :aria-selected="index === list.selected"
      :data-kind="option.kind"
      @mousedown.prevent
      @mousemove="index !== list.selected && emit('select', index)"
      @click="emit('pick', index)"
    >
      <span v-if="option.kind === 'command'" :class="ui.suggestionSigil()" aria-hidden="true"
        >/</span
      >
      <span v-else :class="ui.suggestionIcon()" aria-hidden="true"
        ><component :is="option.icon"
      /></span>
      <span :class="ui.suggestionName()">
        <span
          v-for="(run, at) in markedRuns(nameOf(option.label), list.query)"
          :key="at"
          :class="run.matched ? undefined : ui.suggestionDim()"
          >{{ run.text }}</span
        >
      </span>
      <span v-if="option.detail" :class="ui.suggestionDetail()">{{ option.detail }}</span>
    </div>
  </div>
</template>
