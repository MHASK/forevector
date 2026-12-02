/**
 * Motion mode's playhead: the moment of the timeline the canvas shows, which plays and scrubs, and
 * the top-level frame whose timeline it is. The canvas shows that frame at the playhead while
 * Motion mode is on, as Figma's does, and as the document is once it is off.
 */
import { useRafFn } from '@vueuse/core'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'

import { DEFAULT_MOTION_TIMELINE, motionTimeline } from '@open-pencil/scene-graph/motion'

import type { EditorStore } from '@/app/editor/session/create'

import { timelineRoot } from './timeline'

/** The next moment of a playing timeline after `delta` seconds, and whether it plays on. */
export function playedTime(
  time: number,
  delta: number,
  timeline: { duration: number; loop: boolean }
): { time: number; playing: boolean } {
  const next = time + delta
  if (next < timeline.duration) return { time: next, playing: true }
  if (timeline.loop && timeline.duration > 0)
    return { time: next % timeline.duration, playing: true }
  return { time: timeline.duration, playing: false }
}

export function useMotionPlayback(store: EditorStore) {
  /** Seconds from the start of the timeline. */
  const time = ref(0)
  const playing = ref(false)
  /** The frame last selected into, kept while the selection is empty, as Figma keeps its timeline. */
  const lastRoot = shallowRef<string | null>(null)

  watch(
    () => [[...store.state.selectedIds], store.state.sceneVersion] as const,
    ([selected]) => {
      const root = timelineRoot(store.graph, selected)
      if (root) lastRoot.value = root
    },
    { immediate: true }
  )

  const rootId = computed(() => {
    void store.state.sceneVersion
    const id = lastRoot.value
    return id && store.graph.getNode(id) ? id : null
  })

  const timeline = computed(() => {
    void store.state.sceneVersion
    const root = rootId.value ? store.graph.getNode(rootId.value) : undefined
    return root ? motionTimeline(root) : DEFAULT_MOTION_TIMELINE
  })

  const frames = useRafFn(
    ({ delta }) => {
      const next = playedTime(time.value, delta / 1000, timeline.value)
      time.value = next.time
      if (!next.playing) pause()
    },
    { immediate: false }
  )

  function play() {
    if (time.value >= timeline.value.duration) time.value = 0
    playing.value = true
    frames.resume()
  }

  function pause() {
    playing.value = false
    frames.pause()
  }

  function toggle() {
    if (playing.value) pause()
    else play()
  }

  /** Moves the playhead to the nearest millisecond, the unit the timeline shows, never before 0. */
  function seek(seconds: number) {
    time.value = Math.max(0, Math.round(seconds * 1000) / 1000)
  }

  watch(
    [rootId, time],
    ([id, at]) => {
      if (id) store.previewMotion(id, at)
      else store.stopMotionPreview()
    },
    { immediate: true }
  )
  watch(rootId, () => pause())

  onScopeDispose(() => {
    frames.pause()
    store.stopMotionPreview()
  })

  return { time, playing, rootId, timeline, play, pause, toggle, seek }
}
