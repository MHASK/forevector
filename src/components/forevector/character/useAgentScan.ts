import { useTimeoutFn } from '@vueuse/core'
import { isReasoningUIPart, isTextUIPart, isToolUIPart, type UIMessage } from 'ai'
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { SECOND_MS } from '@open-pencil/std/timing'

import { toolDisplayName, toolSummary } from '@/app/ai/chat/tool-calls/display'
import { toolCallState } from '@/components/chat/tool/state'

/** A pause this short between steps passes without the scan coming back for it. */
const SCAN_RETURN_MS = 0.4 * SECOND_MS

/**
 * Forevector: when the chat shows the Agent scan and what its caption says. It shows while the
 * agent works with nothing streaming: before its reply's first words, while a tool runs (drawing
 * on the canvas, mostly) and in the quiet between steps; text or thinking that streams is its own
 * progress. The caption is the running tool's name and what it works on, or `thinking`.
 */
export function useAgentScan(
  messages: MaybeRefOrGetter<readonly UIMessage[]>,
  working: MaybeRefOrGetter<boolean>,
  thinking: MaybeRefOrGetter<string>
) {
  const reply = computed(() => {
    const last = toValue(messages).at(-1)
    return toValue(working) && last?.role === 'assistant' ? last : undefined
  })
  const streaming = computed(() => {
    const part = reply.value?.parts.at(-1)
    if (!part || !(isTextUIPart(part) || isReasoningUIPart(part))) return false
    return part.state === 'streaming' && part.text.length > 0
  })
  const caption = computed(() => {
    const part = reply.value?.parts.findLast(isToolUIPart)
    if (!part || toolCallState(part) !== 'pending') return toValue(thinking)
    const summary = toolSummary(part)
    return summary ? `${toolDisplayName(part)} · ${summary}` : toolDisplayName(part)
  })
  const wanted = computed(() => toValue(working) && !streaming.value)

  // The scan leaves as soon as words stream and comes back only once they have stopped a moment,
  // so a quick step does not flash it in and out.
  const shown = shallowRef(wanted.value)
  const { start, stop } = useTimeoutFn(() => (shown.value = true), SCAN_RETURN_MS, {
    immediate: false
  })
  watch(wanted, (now) => {
    stop()
    if (!now) shown.value = false
    else if (!shown.value) start()
  })

  return { shown, caption }
}
