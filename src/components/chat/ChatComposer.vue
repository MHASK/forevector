<script setup lang="ts">
import type { CompletionSource } from '@codemirror/autocomplete'
import type { ChatStatus } from 'ai'
import { TooltipProvider } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, useId, useTemplateRef } from 'vue'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { useComposerMemory } from '@/app/forevector/chat/composer/memory'
import { CHAT_COMPOSER_KEYS } from '@/components/chat/composer/keys'
import { useChatEditor } from '@/components/chat/composer/useChatEditor'
import { codeMirrorKey } from '@/components/code-editor/keys'
import ComposerSuggestions from '@/components/forevector/chat/composer/ComposerSuggestions.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import composerTheme from '@/theme/forevector/chat/composer'

/**
 * The chat's message box. Forevector: Aura's composer (aura-shell `components/ui/composer.tsx`,
 * styled by `interface.css` 1111-1380 and `patterns.css` 135-300): one rounded box on the
 * composer's ground, the message field across its top, and a row pinned 12 in from its bottom
 * corners with the model and its effort on the start side and, on the end side, the tools, the ＋
 * and send. While the agent works, Stop sits beside send, filled while the field is empty and
 * outlined once there is text, which send then queues. The `@` and `/` list opens as a tab on the
 * box's top edge. The field keeps a draft per conversation and walks the messages sent in it with
 * the arrow keys (`app/forevector/chat/composer`). ⌘⇧⌫ stops a running turn from anywhere in the
 * box, and ⌘U adds images.
 */
const {
  status,
  disabled = false,
  sendDisabled = false,
  completions = [],
  takeBack,
  conversation = null,
  conversationEmpty = true,
  draftSlot = 'editor',
  dragOver = false,
  canAttach = false
} = defineProps<{
  status: ChatStatus
  disabled?: boolean
  /** The field stays writable, its draft kept, but nothing sends yet, as before AI is set up. */
  sendDisabled?: boolean
  /** What `@` and `/` offer; read once, when the field mounts. */
  completions?: CompletionSource[]
  /** Messages waiting to be sent, taken back into the field by Up on its first line. */
  takeBack?: () => string | null
  /** The conversation shown, whose draft and sent messages the field keeps; null before one. */
  conversation?: string | null
  /** Nothing has been sent in it yet, so its draft is also kept in the chat's new-message slot. */
  conversationEmpty?: boolean
  /** The chat's name for that slot: Home's pane and the editor's chat each keep their own. */
  draftSlot?: string
  /** Files dragged over the chat would land here: the box dims behind an upload mark. */
  dragOver?: boolean
  /** Whether ⌘U may open the file picker now. */
  canAttach?: boolean
}>()
const emit = defineEmits<{
  /** `afterWork` asks, while the agent works, to wait until it has finished (Alt+Enter). */
  submit: [text: string, afterWork: boolean]
  stop: []
  /** Escape while the agent works: stop it and send what is waiting. */
  interrupt: []
  paste: [event: ClipboardEvent]
  /** ⌘U: open the file picker. */
  attach: []
}>()
const ai = useMessages('ai')
const t = useMessages('ai/composer')
const ui = tv(composerTheme)()

/** The agent is replying; messages written now wait for it, so the field stays open. */
const working = computed(() => status === 'streaming' || status === 'submitted')
/** Something runs that Stop ends: a reply, or a turn the chat is still starting. */
const running = computed(() => working.value || disabled)

const memory = useComposerMemory({
  conversation: () => conversation,
  empty: () => conversationEmpty,
  slot: draftSlot,
  restore: (draft) => editor.setText(draft)
})

const host = useTemplateRef<HTMLDivElement>('host')
const listboxId = `chat-suggestions-${useId()}`
const editor = useChatEditor(host, {
  initial: memory.initial(),
  label: () => ai.value.describeChange,
  placeholder: () =>
    working.value
      ? ai.value.queueMessage({ shortcut: formatShortcut(CHAT_COMPOSER_KEYS.followUp) ?? '' })
      : ai.value.describeChange,
  editable: () => !disabled,
  attributes: { 'data-test-id': 'chat-input' },
  completions,
  onSubmit: submit,
  onCancel: () => {
    if (!working.value) return false
    emit('interrupt')
    return true
  },
  onTakeBack: () => takeBack?.() ?? null,
  onRecall: memory.step,
  onChange: memory.save,
  listboxId,
  keys: [
    { key: codeMirrorKey(CHAT_COMPOSER_KEYS.stop), run: () => stop() },
    {
      key: codeMirrorKey(CHAT_COMPOSER_KEYS.attach),
      run: () => {
        if (canAttach) emit('attach')
        return true
      }
    }
  ]
})
const { text, suggestions } = editor

const canSend = computed(() => !disabled && !sendDisabled && Boolean(text.value.trim()))
/** Typed while the agent works, a message waits for it: send queues it. */
const queues = computed(() => working.value && Boolean(text.value.trim()))
const sendLabel = computed(() => (queues.value ? t.value.queueMessage : ai.value.sendMessage))
const sendTip = computed(
  () => `${sendLabel.value}  ${formatShortcut(CHAT_COMPOSER_KEYS.send) ?? ''}`
)
const stopTip = computed(() => `${t.value.cancel}  ${formatShortcut(CHAT_COMPOSER_KEYS.stop)}`)

function submit(afterWork = false) {
  if (disabled || sendDisabled) return
  const message = text.value.trim()
  if (!message) return
  memory.sent(message)
  emit('submit', message, afterWork)
  editor.setText('')
}

function handleSubmit(event: Event) {
  event.preventDefault()
  submit()
}

/** Stops the running turn; true when there was one, so the key goes no further. */
function stop(): boolean {
  if (!running.value) return false
  emit('stop')
  return true
}

/** ⌘⇧⌫ from a control in the box, such as the model menu's trigger; the field has its own. */
function onBoxKeydown(event: KeyboardEvent) {
  const field = host.value
  if (field && event.target instanceof Node && field.contains(event.target)) return
  const mod = event.metaKey || event.ctrlKey
  if (mod && event.shiftKey && event.key === 'Backspace' && stop()) event.preventDefault()
}

/**
 * Puts back a message that could not be sent, unless something new was typed meanwhile.
 * Returns whether it did.
 */
function restoreDraft(draft: string): boolean {
  if (text.value.trim()) return false
  editor.setText(draft)
  return true
}
defineExpose({
  restoreDraft,
  insert: editor.insert,
  focus: editor.focus
})
</script>

<template>
  <TooltipProvider>
    <div :class="ui.area()">
      <form
        :class="ui.wrap()"
        @submit="handleSubmit"
        @paste.stop="emit('paste', $event)"
        @keydown="onBoxKeydown"
      >
        <div
          :class="ui.box()"
          data-slot="chat-composer"
          :data-disabled="disabled || undefined"
          :data-send-disabled="sendDisabled || undefined"
        >
          <div
            v-if="dragOver && !disabled"
            :class="ui.drop()"
            data-slot="drop-overlay"
            aria-hidden="true"
          >
            <icon-lucide-upload />
          </div>
          <div v-if="$slots.attachment" :class="ui.attachments()">
            <slot name="attachment" />
          </div>
          <ComposerSuggestions
            v-if="suggestions"
            :id="listboxId"
            :list="suggestions"
            @select="editor.selectSuggestion"
            @pick="editor.pickSuggestion"
          />
          <div ref="host" :class="ui.field()" @copy.stop @cut.stop />

          <div :class="ui.footer()">
            <div :class="ui.options()"><slot name="model" /></div>
            <div :class="ui.actions()">
              <div :class="ui.tools()"><slot name="tools" /></div>
              <Tip v-if="running" :label="stopTip">
                <button
                  type="button"
                  :class="ui.stop()"
                  :data-emphasis="canSend ? 'secondary' : 'primary'"
                  :aria-label="t.stopResponse"
                  data-test-id="chat-stop-button"
                  @click="emit('stop')"
                >
                  <icon-lucide-square aria-hidden="true" />
                </button>
              </Tip>
              <Tip v-if="!running || canSend" :label="sendTip">
                <button
                  type="submit"
                  :class="ui.send()"
                  :aria-label="sendLabel"
                  :disabled="!canSend"
                  data-test-id="chat-send-button"
                >
                  <icon-lucide-corner-down-left v-if="queues" aria-hidden="true" />
                  <icon-lucide-arrow-up v-else aria-hidden="true" />
                </button>
              </Tip>
            </div>
          </div>
        </div>
      </form>
    </div>
  </TooltipProvider>
</template>
