<script setup lang="ts">
/**
 * Text and color styles as Figma's local styles list them: one row each, the text styles with a
 * specimen in their own type. Styles inherited from a layer show its name; editing one copies it
 * into this project, where the copy wins.
 */
import { computed } from 'vue'

import { type BrandColor, type BrandTextStyle } from '@/app/forevector/canvas/brand/schema'
import { brand, editBrand } from '@/app/forevector/canvas/brand/store'
import { system } from '@/app/forevector/canvas/brand/system'
import { scan } from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'

import ColorField from '../fields/ColorField.vue'
import { BUTTON, CELL, HEADING, inputValue, LABEL, PAGE, TABLE_ROW } from './ui'

const t = fvMessages.system

const textStyles = computed(() => system.value?.textStyles ?? [])
const colors = computed(() => system.value?.colors ?? [])
const own = computed(() => ({
  text: new Set(brand.value?.textStyles.map((style) => style.name)),
  color: new Set(brand.value?.colors.map((color) => color.name))
}))

function editText(style: BrandTextStyle, change: (style: BrandTextStyle) => void) {
  editBrand((kit) => {
    let mine = kit.textStyles.find((each) => each.name === style.name)
    if (!mine) {
      mine = structuredClone(style)
      kit.textStyles.push(mine)
    }
    change(mine)
  })
}

function editColor(color: BrandColor, change: (color: BrandColor) => void) {
  editBrand((kit) => {
    let mine = kit.colors.find((each) => each.name === color.name)
    if (!mine) {
      mine = structuredClone(color)
      kit.colors.push(mine)
    }
    change(mine)
  })
}

function number(event: Event): number | undefined {
  const value = Number.parseFloat(inputValue(event))
  return Number.isFinite(value) ? value : undefined
}

function addText() {
  editBrand((kit) => {
    const name = `Style ${kit.textStyles.length + 1}`
    kit.textStyles.push({
      name,
      family: scan.value.fonts[0] ?? 'Inter',
      weight: 400,
      size: 16,
      usage: ''
    })
  })
}

function addColor() {
  editBrand((kit) =>
    kit.colors.push({
      name: `Color ${kit.colors.length + 1}`,
      value: '#000000',
      role: '',
      usage: ''
    })
  )
}

const TEXT_COLUMNS =
  'grid-cols-[3rem_minmax(8rem,1.3fr)_minmax(7rem,1fr)_3.5rem_3.5rem_3.5rem_minmax(6rem,1fr)_1.5rem]'
const COLOR_COLUMNS =
  'grid-cols-[minmax(7rem,9rem)_minmax(8rem,1fr)_minmax(6rem,0.8fr)_minmax(8rem,1.2fr)_1.5rem]'
const palette = computed(() => colors.value.map((color) => color.value))
</script>

<template>
  <div :class="[PAGE, 'max-w-[60rem]']">
    <section id="fv-text-styles" class="flex scroll-mt-6 flex-col">
      <div class="mb-2 flex items-center justify-between">
        <h3 :class="HEADING">{{ t.textStyles }}</h3>
        <button type="button" :class="BUTTON" @click="addText">
          <icon-lucide-plus class="size-3.5" />
          {{ t.addTextStyle }}
        </button>
      </div>
      <div :class="[TABLE_ROW, TEXT_COLUMNS, LABEL, 'min-h-7']">
        <span />
        <span>Name</span>
        <span>Font</span>
        <span>Size</span>
        <span>Line</span>
        <span>Weight</span>
        <span>Use for</span>
        <span />
      </div>
      <div
        v-for="style in textStyles"
        :key="style.name"
        :class="[TABLE_ROW, TEXT_COLUMNS, 'min-h-12 py-1.5']"
      >
        <span
          class="truncate text-white/90"
          :style="{
            fontFamily: style.family,
            fontWeight: style.weight,
            fontSize: `${Math.min(style.size, 28)}px`,
            lineHeight: 1
          }"
          aria-hidden="true"
        >
          Ag
        </span>
        <div class="flex min-w-0 items-center gap-1.5">
          <input
            :class="[CELL, 'flex-1']"
            :value="style.name"
            aria-label="Style name"
            @keydown.stop
            @change="editText(style, (mine) => (mine.name = inputValue($event)))"
          />
        </div>
        <input
          :class="CELL"
          :value="style.family"
          aria-label="Font"
          list="system-fonts"
          @keydown.stop
          @change="editText(style, (mine) => (mine.family = inputValue($event)))"
        />
        <input
          :class="CELL"
          :value="style.size"
          aria-label="Size"
          inputmode="decimal"
          @keydown.stop
          @change="editText(style, (mine) => (mine.size = number($event) ?? mine.size))"
        />
        <input
          :class="CELL"
          :value="style.lineHeight ?? ''"
          aria-label="Line height"
          placeholder="Auto"
          inputmode="decimal"
          @keydown.stop
          @change="editText(style, (mine) => (mine.lineHeight = number($event)))"
        />
        <input
          :class="CELL"
          :value="style.weight"
          aria-label="Weight"
          inputmode="numeric"
          @keydown.stop
          @change="editText(style, (mine) => (mine.weight = number($event) ?? mine.weight))"
        />
        <div class="flex min-w-0 items-center gap-1">
          <input
            :class="[CELL, 'flex-1']"
            :value="style.usage"
            aria-label="Use for"
            placeholder="—"
            @keydown.stop
            @change="editText(style, (mine) => (mine.usage = inputValue($event)))"
          />
        </div>
        <IconButton
          v-if="own.text.has(style.name)"
          :label="`Delete ${style.name}`"
          @click="
            editBrand(
              (kit) => (kit.textStyles = kit.textStyles.filter((each) => each.name !== style.name))
            )
          "
        >
          <icon-lucide-minus class="size-3.5" />
        </IconButton>
        <icon-lucide-link-2 v-else class="size-3 text-white/35" :aria-label="t.inherited" />
      </div>
      <p v-if="textStyles.length === 0" :class="[LABEL, 'py-3']">No text styles yet.</p>
      <datalist id="system-fonts">
        <option v-for="font in scan.fonts" :key="font" :value="font" />
      </datalist>
    </section>

    <section id="fv-color-styles" class="flex scroll-mt-6 flex-col">
      <div class="mb-2 flex items-center justify-between">
        <h3 :class="HEADING">{{ t.colorStyles }}</h3>
        <button type="button" :class="BUTTON" @click="addColor">
          <icon-lucide-plus class="size-3.5" />
          Create color style
        </button>
      </div>
      <p :class="[LABEL, 'mb-2']">
        Named brand colors with their role, for people and checks. For light and dark or brand
        modes, use Variables.
      </p>
      <div :class="[TABLE_ROW, COLOR_COLUMNS, LABEL, 'min-h-7']">
        <span>Color</span>
        <span>Name</span>
        <span>Role</span>
        <span>Use for</span>
        <span />
      </div>
      <div v-for="color in colors" :key="color.name" :class="[TABLE_ROW, COLOR_COLUMNS, 'py-1.5']">
        <ColorField
          :value="color.value"
          :theme="palette"
          @commit="(value) => value && editColor(color, (mine) => (mine.value = value))"
        />
        <input
          :class="CELL"
          :value="color.name"
          aria-label="Color name"
          @keydown.stop
          @change="editColor(color, (mine) => (mine.name = inputValue($event)))"
        />
        <input
          :class="CELL"
          :value="color.role"
          aria-label="Role"
          placeholder="—"
          @keydown.stop
          @change="editColor(color, (mine) => (mine.role = inputValue($event)))"
        />
        <input
          :class="CELL"
          :value="color.usage"
          aria-label="Use for"
          placeholder="—"
          @keydown.stop
          @change="editColor(color, (mine) => (mine.usage = inputValue($event)))"
        />
        <IconButton
          v-if="own.color.has(color.name)"
          :label="`Delete ${color.name}`"
          @click="
            editBrand((kit) => (kit.colors = kit.colors.filter((each) => each.name !== color.name)))
          "
        >
          <icon-lucide-minus class="size-3.5" />
        </IconButton>
        <icon-lucide-link-2 v-else class="size-3 text-white/35" :aria-label="t.inherited" />
      </div>
      <p v-if="colors.length === 0" :class="[LABEL, 'py-3']">No color styles yet.</p>
    </section>
  </div>
</template>
