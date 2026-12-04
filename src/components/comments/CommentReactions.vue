<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { CommentReaction } from '@open-pencil/scene-graph'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'

import Tip from '@/components/ui/overlay/Tip.vue'
import theme from '@/theme/forevector/comments/message'

const {
  reactions,
  me,
  interactive = false,
  adding = false
} = defineProps<{
  reactions: readonly CommentReaction[]
  me: string
  interactive?: boolean
  adding?: boolean
}>()

const emit = defineEmits<{ toggle: [emoji: string]; add: [anchor: HTMLElement] }>()

const text = useMessages('comments/message')
const { locale } = useLocale()
const ui = tv(theme)()

const chips = computed(() => {
  const names = new Intl.ListFormat(locale.value, { type: 'conjunction' })
  return reactions.map((reaction) => ({
    emoji: reaction.emoji,
    count: reaction.by.length,
    mine: me !== '' && reaction.by.includes(me),
    label: text.value.reactedWith({ names: names.format(reaction.by), emoji: reaction.emoji })
  }))
})

function add(event: MouseEvent) {
  if (event.currentTarget instanceof HTMLElement) emit('add', event.currentTarget)
}
</script>

<template>
  <ul :class="ui.reactions()" :aria-label="text.reactions" data-slot="comment-reactions">
    <li v-for="chip in chips" :key="chip.emoji">
      <Tip v-if="interactive" as-child :label="chip.label">
        <button
          type="button"
          :class="ui.reaction()"
          :aria-label="chip.label"
          :aria-pressed="chip.mine"
          data-interactive
          :data-mine="chip.mine || undefined"
          data-test-id="comment-reaction"
          @click="emit('toggle', chip.emoji)"
        >
          <span :class="ui.reactionEmoji()" aria-hidden="true">{{ chip.emoji }}</span>
          <span :class="ui.reactionCount()" aria-hidden="true">{{ chip.count }}</span>
        </button>
      </Tip>
      <Tip v-else as-child :label="chip.label">
        <span
          role="img"
          :class="ui.reaction()"
          :aria-label="chip.label"
          :data-mine="chip.mine || undefined"
          data-test-id="comment-reaction"
        >
          <span :class="ui.reactionEmoji()" aria-hidden="true">{{ chip.emoji }}</span>
          <span :class="ui.reactionCount()" aria-hidden="true">{{ chip.count }}</span>
        </span>
      </Tip>
    </li>
    <li v-if="interactive">
      <Tip as-child :label="text.addReaction">
        <button
          type="button"
          :class="ui.addReaction()"
          :aria-label="text.addReaction"
          aria-haspopup="dialog"
          :aria-expanded="adding"
          data-test-id="comment-add-reaction-chip"
          @click="add"
        >
          <icon-lucide-smile-plus />
        </button>
      </Tip>
    </li>
  </ul>
</template>
