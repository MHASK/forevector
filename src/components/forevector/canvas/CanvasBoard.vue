<script setup lang="ts">
/**
 * One artboard: its page in a frame of the artboard's size, placed on the canvas. The frame runs no
 * scripts; the canvas listens to its pointer, wheel, and key events, which it passes up.
 */
import { onBeforeUnmount, shallowRef, useTemplateRef, watch } from 'vue'

import { syncTokens, tokensCSS } from '@/app/forevector/canvas/bind'
import { carriesFiles, dropOnBoard, pasteImages } from '@/app/forevector/canvas/image'
import { boardDocument, projectBaseURL } from '@/app/forevector/canvas/project'
import {
  boardVersions,
  project,
  registerFrame,
  tool,
  unregisterFrame
} from '@/app/forevector/canvas/state'
import { drawsShape } from '@/app/forevector/canvas/tools'

export type FrameEventKind =
  | 'move'
  | 'down'
  | 'up'
  | 'dblclick'
  | 'wheel'
  | 'key'
  | 'keyup'
  | 'contextmenu'
  | 'leave'

const {
  name,
  x,
  y,
  w,
  h,
  label = ''
} = defineProps<{
  name: string
  x: number
  y: number
  w: number
  h: number
  label?: string
}>()
const emit = defineEmits<{ frame: [kind: FrameEventKind, event: Event, board: string] }>()

const frame = useTemplateRef<HTMLIFrameElement>('frame')
const srcdoc = shallowRef('')

function render(version: number) {
  const current = project.value
  const file = current?.files.get(name)
  // The version mark loads the frame again even when an undo brings back the very text it was
  // first given, which the frame's own edits have since moved on from.
  srcdoc.value =
    file && current
      ? `${boardDocument(file.source, projectBaseURL(current))}\n<!-- ${version} -->`
      : ''
}
// The frame loads again only when the file changes outside the editor (an agent, an undo);
// the editor's own edits are already in the page it shows.
watch(() => boardVersions.value.get(name) ?? 0, render, { immediate: true })

// Variables the artboard uses show their current values, as the Brand view changes them.
watch(tokensCSS, () => syncTokens(frame.value?.contentDocument))

let detach: (() => void) | null = null

function cursorFor(kind: typeof tool.value): string {
  return drawsShape(kind) ? 'crosshair' : ''
}

function onLoad() {
  const element = frame.value
  const doc = element?.contentDocument
  if (!element || !doc) return
  detach?.()
  syncTokens(doc)
  const send = (kind: FrameEventKind) => (event: Event) => emit('frame', kind, event, name)
  const stopNavigation = (event: Event) => {
    const target = event.target as Element | null
    if (target?.closest?.('a, button, label, summary, input, select')) event.preventDefault()
  }
  const listeners: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [
    [doc, 'pointermove', send('move')],
    [doc, 'pointerdown', send('down')],
    // Forevector: releases end drags and Space-panning, which would otherwise stick when the
    // pointer or the key comes up over an artboard.
    [doc, 'pointerup', send('up')],
    [doc, 'keyup', send('keyup')],
    [doc, 'contextmenu', send('contextmenu')],
    // The page's own image and link dragging would fight moving elements.
    [doc, 'dragstart', (event) => event.preventDefault()],
    // Image files dropped or pasted here are placed in the artboard, as Figma places them.
    [doc, 'dragover', (event) => carriesFiles(event as DragEvent) && event.preventDefault()],
    [doc, 'drop', (event) => dropOnBoard(event as DragEvent, name)],
    [doc, 'paste', (event) => pasteImages(event as ClipboardEvent)],
    [doc, 'dblclick', send('dblclick')],
    [doc, 'wheel', send('wheel'), { passive: false }],
    [doc, 'keydown', send('key')],
    [doc.documentElement, 'pointerleave', send('leave')],
    [doc, 'click', stopNavigation],
    [doc, 'submit', (event) => event.preventDefault()]
  ]
  for (const [target, type, listener, options] of listeners)
    target.addEventListener(type, listener, options)
  detach = () => {
    for (const [target, type, listener] of listeners) target.removeEventListener(type, listener)
  }
  doc.documentElement.style.cursor = cursorFor(tool.value)
  registerFrame(name, element)
}

watch(tool, (kind) => {
  const root = frame.value?.contentDocument?.documentElement
  if (root) root.style.cursor = cursorFor(kind)
})

onBeforeUnmount(() => {
  detach?.()
  if (frame.value) unregisterFrame(name, frame.value)
})
</script>

<template>
  <iframe
    ref="frame"
    :srcdoc="srcdoc"
    sandbox="allow-same-origin"
    :aria-label="label || name"
    class="absolute block border-0 bg-white"
    :style="{ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` }"
    @load="onLoad"
  />
</template>
