<script setup lang="ts">
/**
 * Typography, as Figma's: the text style the layer uses, its font, weight and size, its line
 * height and letter spacing, and its alignment and decoration. The size and line height take
 * number variables.
 */
import { computed } from 'vue'

import { textStyleOf, WEIGHT_NAMES } from '@/app/forevector/canvas/inspect'
import { fontStack, px, variableField } from '@/app/forevector/canvas/props'
import type { ElementReading } from '@/app/forevector/canvas/read'
import { revision, scan, selectedElement, setStyle, setStyles } from '@/app/forevector/canvas/state'

import IconToggle from '../fields/IconToggle.vue'
import PropField from '../fields/PropField.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'
import PropSegments from '../fields/PropSegments.vue'
import SelectField from '../fields/SelectField.vue'
import { fontOptions, TEXT_ALIGNS, WEIGHT_OPTIONS } from './text-options'

const { read } = defineProps<{ read: ElementReading }>()

const textStyleOptions = computed(() =>
  scan.value.styles.map((style) => ({
    value: `${style.name}|${style.size}`,
    label: style.name,
    hint: `${style.size}px`,
    preview: {
      fontSize: `${Math.min(15, Math.max(11, 9 + style.size * 0.15))}px`,
      fontWeight: style.weight
    }
  }))
)
const currentTextStyle = computed(() => {
  void revision.value
  const element = selectedElement.value
  const style = element ? textStyleOf(element, scan.value.styles) : null
  return style ? `${style.name}|${style.size}` : null
})

function applyTextStyle(key: string) {
  const style = scan.value.styles.find((entry) => `${entry.name}|${entry.size}` === key)
  if (!style) return
  setStyles({
    'font-family': style.family,
    'font-size': `${style.size}px`,
    'font-weight': style.weight,
    'line-height': style.lineHeight === 'normal' ? null : style.lineHeight,
    'letter-spacing': style.letterSpacing === 'normal' ? null : style.letterSpacing
  })
}

const fonts = computed(() => fontOptions(scan.value.fonts))

function toggleDecoration(kind: 'underline' | 'line-through') {
  const set = new Set<string>()
  if (read.underline) set.add('underline')
  if (read.strike) set.add('line-through')
  if (set.has(kind)) set.delete(kind)
  else set.add(kind)
  setStyle('text-decoration-line', set.size > 0 ? [...set].join(' ') : 'none')
}
</script>

<template>
  <PropSection label="Typography">
    <PropRow v-if="textStyleOptions.length > 0" label="Text style">
      <div class="col-span-2 flex">
        <SelectField
          :options="textStyleOptions"
          :value="currentTextStyle"
          :display="currentTextStyle?.split('|')[0] ?? 'None'"
          searchable
          placeholder="Search styles"
          @select="applyTextStyle"
        />
      </div>
    </PropRow>
    <PropRow>
      <div class="col-span-2 flex">
        <SelectField
          :options="fonts"
          :value="read.family"
          searchable
          placeholder="Search fonts"
          @select="(family) => setStyle('font-family', fontStack(family))"
        />
      </div>
    </PropRow>
    <PropRow>
      <div class="flex min-w-0">
        <SelectField
          :options="WEIGHT_OPTIONS"
          :value="read.weight"
          :display="WEIGHT_NAMES[read.weight] ?? read.weight"
          @select="(weight) => setStyle('font-weight', weight)"
        />
      </div>
      <PropField
        :value="read.size"
        label="Font size"
        v-bind="variableField('font-size')"
        @commit="(v) => setStyle('font-size', px(v))"
      />
    </PropRow>
    <PropRow :label="['Line height', 'Letter spacing']">
      <PropField
        :value="read.lineHeight"
        label="Line height"
        v-bind="variableField('line-height')"
        @commit="(v) => setStyle('line-height', px(v))"
      >
        <template #icon><icon-lucide-move-vertical class="size-3" /></template>
      </PropField>
      <PropField
        :value="read.letterSpacing"
        :step="0.1"
        label="Letter spacing"
        @commit="(v) => setStyle('letter-spacing', px(v))"
      >
        <template #icon><icon-lucide-move-horizontal class="size-3" /></template>
      </PropField>
    </PropRow>
    <PropRow label="Alignment">
      <div class="flex min-w-0">
        <PropSegments
          :options="[...TEXT_ALIGNS]"
          :value="read.textAlign"
          @select="(v) => setStyle('text-align', v)"
        />
      </div>
      <div class="flex h-6 rounded-[0.3125rem] bg-[#383838]">
        <IconToggle
          label="Underline"
          :pressed="read.underline"
          @click="toggleDecoration('underline')"
        >
          <icon-lucide-underline class="size-3.5" />
        </IconToggle>
        <IconToggle
          label="Strikethrough"
          :pressed="read.strike"
          @click="toggleDecoration('line-through')"
        >
          <icon-lucide-strikethrough class="size-3.5" />
        </IconToggle>
      </div>
    </PropRow>
  </PropSection>
</template>
