<script setup lang="ts">
/**
 * The Properties tab for one element of an artboard, laid out as Figma UI3's design panel: the
 * layer's name with Create component, then its component properties, Position, Layout,
 * Appearance, Typography, Fill, Stroke, Effects and Export. Each control reads the live element
 * and writes CSS back to it as inline style, so the artboard's file says it plainly.
 */
import { computed, shallowRef } from 'vue'

import { positionMode, setPositionMode, type PositionMode } from '@/app/forevector/canvas/inspect'
import { readElement } from '@/app/forevector/canvas/read'
import {
  commit,
  editElement,
  readOnly,
  revision,
  selectedBoard,
  selectedElement
} from '@/app/forevector/canvas/state'

import ExportProps from './fields/ExportProps.vue'
import PropField from './fields/PropField.vue'
import PropGroup from './fields/PropGroup.vue'
import PropRow from './fields/PropRow.vue'
import SelectField from './fields/SelectField.vue'
import AppearanceProps from './props/AppearanceProps.vue'
import ComponentProps from './props/ComponentProps.vue'
import EffectsProps from './props/EffectsProps.vue'
import LayoutProps from './props/LayoutProps.vue'
import PaintProps from './props/PaintProps.vue'
import PositionProps from './props/PositionProps.vue'
import PropsHeader from './props/PropsHeader.vue'
import StrokeProps from './props/StrokeProps.vue'
import TypographyProps from './props/TypographyProps.vue'

const element = computed(() => selectedElement.value)

/** A snapshot of what the controls show, read again after every edit. */
const read = computed(() => {
  void revision.value
  return element.value ? readElement(element.value) : null
})

/** Text is painted by its color, as a Figma text layer's fill is; anything else by its background. */
const isText = computed(() => read.value?.kind === 'Text')

const positionOptions = [
  { value: 'inline', label: 'In flow' },
  { value: 'absolute', label: 'Absolute' },
  { value: 'fixed', label: 'Fixed' },
  { value: 'sticky', label: 'Sticky' }
] as const satisfies { value: PositionMode; label: string }[]

function setLink(href: string) {
  const el = element.value
  const board = selectedBoard.value
  if (!el || !board) return
  if (el.localName === 'a') {
    if (href) el.setAttribute('href', href)
    else el.removeAttribute('href')
  } else if (href) {
    const link = el.ownerDocument.createElement('a')
    link.setAttribute('href', href)
    link.style.setProperty('color', 'inherit')
    link.style.setProperty('text-decoration', 'none')
    el.replaceWith(link)
    link.append(el)
  }
  commit(board)
}

const advancedOpen = shallowRef(false)
</script>

<template>
  <div v-if="read" class="pb-6">
    <PropsHeader :kind="read.kind" />
    <ComponentProps />
    <PositionProps :read="read" />
    <LayoutProps :read="read" />
    <AppearanceProps :read="read" />
    <TypographyProps v-if="read.text" :read="read" />
    <PaintProps
      v-if="isText"
      label="Fill"
      property="color"
      :value="read.color"
      :against="read.against"
      :removable="false"
    />
    <PaintProps
      v-if="read.tag === 'svg'"
      label="Fill"
      property="fill"
      :value="read.svgFill"
      added="#D9D9D9"
      cleared="none"
    />
    <!-- A line has a stroke and no fill, as Figma's. -->
    <PaintProps
      v-else-if="read.kind !== 'Line'"
      :label="isText ? 'Background' : 'Fill'"
      property="background-color"
      :value="read.fill"
    />
    <StrokeProps :read="read" />
    <EffectsProps :read="read" />
    <!-- Forevector: a viewer's panel is locked; the panel shows Export after it, open to them. -->
    <ExportProps v-if="selectedBoard && !readOnly" :board="selectedBoard" :element="element" />

    <PropGroup v-model:open="advancedOpen" label="Advanced" collapsible>
      <div class="flex flex-col gap-[0.4375rem] ps-4 pe-2 pb-2">
        <PropRow :label="['Tag', 'Position']">
          <span class="truncate text-[0.6875rem] text-white/70">&lt;{{ read.tag }}&gt;</span>
          <div class="flex min-w-0">
            <SelectField
              :options="[...positionOptions]"
              :value="element ? positionMode(element) : 'inline'"
              @select="(mode) => editElement((el) => setPositionMode(el, mode))"
            />
          </div>
        </PropRow>
        <PropRow label="Link">
          <PropField
            class="col-span-2"
            :value="read.href"
            placeholder="https://…"
            label="Link"
            @commit="setLink"
          />
        </PropRow>
        <PropRow :label="['Class', 'ID']">
          <PropField
            :value="read.classes"
            label="Class"
            @commit="
              (v) =>
                editElement((el) => (v ? el.setAttribute('class', v) : el.removeAttribute('class')))
            "
          />
          <PropField
            :value="read.id"
            label="ID"
            @commit="(v) => editElement((el) => (v ? (el.id = v) : el.removeAttribute('id')))"
          />
        </PropRow>
        <textarea
          class="h-24 w-full resize-y rounded-[0.3125rem] bg-[#383838] p-2 font-mono text-[0.6875rem] text-white/85 outline-none focus:outline-1 focus:outline-[#0c8ce9]"
          :value="read.cssText"
          spellcheck="false"
          aria-label="Inline style"
          @keydown.stop
          @change="
            editElement((el) => (el.style.cssText = ($event.target as HTMLTextAreaElement).value))
          "
        />
      </div>
    </PropGroup>
  </div>
</template>
