<script setup lang="ts">
import { useLocalStorage, useTimeoutFn } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'

import { presenceBubbleOrigin, presenceInk, presenceStyle } from '@open-pencil/core/canvas'
import { worldToScreen, type ViewportTransform } from '@open-pencil/core/geometry'
import { colorToCSS } from '@open-pencil/scene-graph/color'
import { useMessages } from '@open-pencil/vue/i18n'

import { roomForStore } from '@/app/collab/rooms'
import { useActiveEditorStoreRef } from '@/app/editor/active-store'
import { registerAgentLogoArt } from '@/app/forevector/ai/logo-art'
import { bevelCSS } from '@/app/forevector/presence/bevel'
import { canChat, cursorChatState, dispatchChat } from '@/app/forevector/presence/chat/controller'
import { CHAT_CLOSED, clampChatText } from '@/app/forevector/presence/chat/state'
import chatTheme, { cursorChatTransition } from '@/theme/forevector/presence/chat'

const { view } = defineProps<{ view: ViewportTransform }>()

const HINT_KEY = 'forevector:cursor-chat:hinted'
const HINT_MS = 4_000

registerAgentLogoArt()

const storeRef = useActiveEditorStoreRef()
const messages = useMessages('collaboration')
const ui = tv(chatTheme)()
const input = useTemplateRef<HTMLTextAreaElement>('input')
const draft = ref('')
const composing = ref(false)
const hinted = useLocalStorage(HINT_KEY, false)
const hinting = ref(false)

const state = computed(() => {
  const store = storeRef.value
  return store ? cursorChatState(store).value : CHAT_CLOSED
})
const room = computed(() => (storeRef.value ? roomForStore(storeRef.value) : undefined))
const color = computed(() => room.value?.identity.color ?? null)

const pointer = computed(() => {
  const store = storeRef.value
  if (!store) return null
  const { cursorCanvasX: x, cursorCanvasY: y } = store.state
  if (x === null || y === null || x === undefined || y === undefined) return null
  return worldToScreen(view, { x, y })
})

const look = computed(() => {
  const style = presenceStyle()
  const origin = presenceBubbleOrigin(style)
  return { style, origin }
})

const bubbleStyle = computed(() => {
  const at = pointer.value
  const fill = color.value
  if (!at || !fill) return null
  const { style, origin } = look.value
  return {
    transform: `translate(${at.x + origin.x}px, ${at.y + origin.y}px)`,
    ...bevelCSS(fill, { lift: true }),
    color: colorToCSS(presenceInk(fill)),
    borderRadius: `${style.chat.radius}px`,
    padding: `${style.chat.paddingY}px ${style.chat.paddingX}px`
  }
})

const hintStyle = computed(() => {
  const at = pointer.value
  if (!at) return null
  const { origin } = look.value
  return { transform: `translate(${at.x + origin.x}px, ${at.y + origin.y}px)` }
})

const shown = computed(() => state.value.kind !== 'closed' && !!bubbleStyle.value)
const othersHere = computed(() => {
  const store = storeRef.value
  return !!store && store.state.presenceCursors.some((cursor) => cursor.kind === 'person')
})

watch(
  () => state.value.kind,
  async (kind, previous) => {
    if (kind !== 'composing') return
    if (previous !== 'composing') draft.value = ''
    hinting.value = false
    hinted.value = true
    await nextTick()
    input.value?.focus()
  }
)

const { start: startHint } = useTimeoutFn(
  () => {
    hinting.value = false
    hinted.value = true
  },
  HINT_MS,
  { immediate: false }
)

watch(
  () =>
    !hinted.value &&
    othersHere.value &&
    !!pointer.value &&
    !!storeRef.value &&
    canChat(storeRef.value),
  (ready) => {
    if (!ready || hinting.value) return
    hinting.value = true
    startHint()
  }
)

function send(event: { type: 'input'; text: string }) {
  const store = storeRef.value
  if (store) dispatchChat(store, event)
}

function onInput(event: Event) {
  const target = event.target as HTMLTextAreaElement
  draft.value = target.value
  if (composing.value || (event as InputEvent).isComposing) return
  const clamped = clampChatText(target.value)
  if (clamped !== target.value) draft.value = clamped
  send({ type: 'input', text: clamped })
}

function onCompositionEnd(event: CompositionEvent) {
  composing.value = false
  onInput(event)
}

function onKeydown(event: KeyboardEvent) {
  const store = storeRef.value
  if (!store) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    dispatchChat(store, { type: 'cancel' })
    return
  }
  if (event.key !== 'Enter' || event.isComposing || composing.value || event.keyCode === 229) return
  event.preventDefault()
  dispatchChat(store, { type: 'submit', now: Date.now() })
}

function onBlur() {
  const store = storeRef.value
  if (store && state.value.kind === 'composing')
    dispatchChat(store, { type: 'blur', now: Date.now() })
}
</script>

<template>
  <div :class="ui.layer()">
    <Transition v-bind="cursorChatTransition">
      <div
        v-if="shown && bubbleStyle"
        data-test-id="cursor-chat"
        :data-state="state.kind"
        :class="ui.bubble()"
        :style="bubbleStyle"
      >
        <template v-if="state.kind === 'composing'">
          <span :class="ui.mirror()" aria-hidden="true">{{
            draft || messages.cursorChatPlaceholder
          }}</span>
          <textarea
            ref="input"
            data-test-id="cursor-chat-input"
            rows="1"
            autocomplete="off"
            spellcheck="false"
            enterkeyhint="send"
            :class="ui.input()"
            :value="draft"
            :placeholder="messages.cursorChatPlaceholder"
            :aria-label="messages.cursorChat"
            @input="onInput"
            @compositionstart="composing = true"
            @compositionend="onCompositionEnd"
            @keydown="onKeydown"
            @blur="onBlur"
          />
        </template>
        <span v-else-if="state.kind === 'sent'" :class="ui.sent()">{{ state.text }}</span>
      </div>
    </Transition>
    <Transition v-bind="cursorChatTransition">
      <span
        v-if="hinting && !shown && hintStyle"
        data-test-id="cursor-chat-hint"
        :class="ui.hint()"
        :style="hintStyle"
        >{{ messages.cursorChatHint }}</span
      >
    </Transition>
  </div>
</template>
