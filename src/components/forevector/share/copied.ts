import { createGlobalState, useTimeoutFn } from '@vueuse/core'
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'

/** How long Share's copied notice stays, as the measured one does. */
const NOTICE_MS = 2500

/**
 * Forevector: Share's copied notice, shown when Share copies a link or an embed code: the link
 * copied by default, or the message given. A second copy while it shows keeps it up for the full
 * time again. Every Share that copies mounts a notice; the first one mounted draws it.
 */
export const useLinkCopiedNotice = createGlobalState(() => {
  const visible = ref(false)
  const message = ref<string | null>(null)
  const hosts = shallowRef<readonly symbol[]>([])
  const timer = useTimeoutFn(
    () => {
      visible.value = false
    },
    NOTICE_MS,
    { immediate: false }
  )
  function show(text: string | null = null) {
    timer.stop()
    message.value = text
    visible.value = true
    timer.start()
  }
  /** Mounts a notice; true while it is the one that draws. */
  function host() {
    const id = Symbol('notice')
    onMounted(() => {
      hosts.value = [...hosts.value, id]
    })
    onUnmounted(() => {
      hosts.value = hosts.value.filter((entry) => entry !== id)
    })
    return computed(() => hosts.value[0] === id)
  }
  return { visible, message, show, host }
})
