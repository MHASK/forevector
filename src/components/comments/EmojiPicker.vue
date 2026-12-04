<script setup lang="ts">
import { PopoverContent, PopoverPortal } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  emojiEntry,
  emojiSkinTone,
  frequentEmoji,
  rememberEmoji,
  searchEmoji,
  SKIN_TONES,
  withSkinTone
} from '@/app/forevector/comments/emoji'
import { EMOJI_GROUPS, type EmojiEntry } from '@/app/forevector/comments/emoji-data'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import theme from '@/theme/forevector/comments/message'

const { reference, anchor = null } = defineProps<{
  reference: { getBoundingClientRect(): DOMRect; contextElement?: Element }
  anchor?: HTMLElement | null
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ pick: [emoji: string] }>()

const GRID_COLUMNS = 8

const text = useMessages('comments/message')
const ui = tv(theme)()
const popover = usePopoverUI({ content: ui.picker() })
const query = ref('')
const choosingTone = ref(false)
const field = useTemplateRef<HTMLInputElement>('field')
const scroller = useTemplateRef<HTMLElement>('scroller')

const toneNames = computed(() => [
  text.value.toneDefault,
  text.value.toneLight,
  text.value.toneMediumLight,
  text.value.toneMedium,
  text.value.toneMediumDark,
  text.value.toneDark
])
const thumb = computed(() => `👍${SKIN_TONES[emojiSkinTone.value] ?? ''}`)

const cellOf = (entry: EmojiEntry) => ({
  char: withSkinTone(entry, emojiSkinTone.value),
  name: entry.name
})

const sections = computed(() => {
  const typed = query.value.trim()
  if (typed) {
    return [
      { id: 'results', label: text.value.searchResults, cells: searchEmoji(typed).map(cellOf) }
    ]
  }
  const frequent = frequentEmoji.value.map((char) => ({
    char,
    name: emojiEntry(char)?.name ?? char
  }))
  return [
    { id: 'frequent', label: text.value.frequentlyUsed, cells: frequent },
    ...EMOJI_GROUPS.map((group) => ({
      id: group.id,
      label: text.value[group.id],
      cells: group.emoji.map(cellOf)
    }))
  ]
})
const first = computed(() => sections.value[0]?.cells[0]?.char)
const nothingFound = computed(() => sections.value.every((section) => section.cells.length === 0))

function pick(char: string) {
  rememberEmoji(char)
  emit('pick', char)
  open.value = false
}

function cells(): HTMLButtonElement[] {
  return [...(scroller.value?.querySelectorAll<HTMLButtonElement>('[data-emoji]') ?? [])]
}

function onFieldKeydown(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'Enter' && first.value) {
    event.preventDefault()
    pick(first.value)
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    cells()[0]?.focus()
  }
}

function onGridKeydown(event: KeyboardEvent) {
  const steps: Record<string, number> = {
    ArrowRight: 1,
    ArrowLeft: -1,
    ArrowDown: GRID_COLUMNS,
    ArrowUp: -GRID_COLUMNS
  }
  const step = steps[event.key]
  if (step === undefined || !(event.target instanceof HTMLElement)) return
  const all = cells()
  const index = all.indexOf(event.target as HTMLButtonElement)
  if (index === -1) return
  event.preventDefault()
  const next = index + step
  if (next < 0) field.value?.focus()
  else all[Math.min(next, all.length - 1)]?.focus()
}

function chooseTone(tone: number) {
  emojiSkinTone.value = tone
  choosingTone.value = false
  field.value?.focus()
}

function onOpenFocus(event: Event) {
  event.preventDefault()
  field.value?.focus()
}

function onCloseFocus(event: Event) {
  event.preventDefault()
  if (anchor?.isConnected) anchor.focus()
}
</script>

<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverPortal>
      <PopoverContent
        :reference="reference"
        side="bottom"
        align="start"
        :side-offset="4"
        :collision-padding="8"
        :class="popover.content"
        :aria-label="text.pickEmoji"
        data-slot="emoji-picker"
        data-canvas-obstacle
        @open-auto-focus="onOpenFocus"
        @close-auto-focus="onCloseFocus"
      >
        <div :class="ui.pickerSearch()">
          <input
            ref="field"
            v-model="query"
            type="text"
            :placeholder="text.searchEmoji"
            :aria-label="text.searchEmoji"
            :class="ui.pickerField()"
            autocomplete="off"
            spellcheck="false"
            @keydown="onFieldKeydown"
          />
        </div>
        <div ref="scroller" :class="ui.pickerScroll()" @keydown="onGridKeydown">
          <p v-if="nothingFound" :class="ui.pickerEmpty()">{{ text.noEmoji }}</p>
          <section
            v-for="section in sections"
            v-show="section.cells.length > 0"
            :key="section.id"
            :aria-label="section.label"
          >
            <h3 :class="ui.pickerLabel()">{{ section.label }}</h3>
            <div :class="ui.pickerGrid()">
              <button
                v-for="(cell, index) in section.cells"
                :key="`${cell.char}-${index}`"
                type="button"
                :class="ui.pickerCell()"
                :aria-label="cell.name"
                :data-emoji="cell.char"
                :data-first="(query.trim() !== '' && cell.char === first) || undefined"
                @click="pick(cell.char)"
              >
                {{ cell.char }}
              </button>
            </div>
          </section>
        </div>
        <div :class="ui.pickerFoot()">
          <ul v-if="choosingTone" :class="ui.tones()" :aria-label="text.skinTone">
            <li v-for="(mark, index) in SKIN_TONES" :key="index">
              <button
                type="button"
                :class="ui.tone()"
                :aria-label="toneNames[index]"
                :aria-pressed="emojiSkinTone === index"
                @click="chooseTone(index)"
              >
                {{ `👍${mark}` }}
              </button>
            </li>
          </ul>
          <button
            v-else
            type="button"
            :class="ui.toneButton()"
            :aria-expanded="false"
            data-test-id="emoji-skin-tone"
            @click="choosingTone = true"
          >
            <span :class="ui.toneEmoji()" aria-hidden="true">{{ thumb }}</span>
            {{ text.skinTone }}
          </button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
