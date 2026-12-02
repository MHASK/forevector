<script setup lang="ts">
/**
 * Layout, as Figma's: the flow of the layer's children (freeform, a vertical or horizontal stack,
 * or a grid), its width and height (fixed, hugging its contents or filling its parent), and for a
 * stack or grid, how the children align, the gap between them, the padding around them, and
 * whether the layer clips them.
 */
import { computed, shallowRef } from 'vue'
import IconArrowDown from '~icons/lucide/arrow-down'
import IconArrowRight from '~icons/lucide/arrow-right'
import IconGrid from '~icons/lucide/layout-grid'
import IconFree from '~icons/lucide/square-dashed'

import { setSizeMode, type SizeMode } from '@/app/forevector/canvas/inspect'
import { pairField, px, variableField } from '@/app/forevector/canvas/props'
import type { ElementReading } from '@/app/forevector/canvas/read'
import { editElement, setStyle, setStyles } from '@/app/forevector/canvas/state'

import IconToggle from '../fields/IconToggle.vue'
import ModeMenu from '../fields/ModeMenu.vue'
import PropField from '../fields/PropField.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'
import PropSegments from '../fields/PropSegments.vue'

type Flow = 'none' | 'column' | 'row' | 'grid'
type Place = 'flex-start' | 'center' | 'flex-end'

const { read } = defineProps<{ read: ElementReading }>()

const FLOW = [
  { value: 'none', title: 'Freeform', icon: IconFree },
  { value: 'column', title: 'Vertical stack', icon: IconArrowDown },
  { value: 'row', title: 'Horizontal stack', icon: IconArrowRight },
  { value: 'grid', title: 'Grid', icon: IconGrid }
] as const

/** A layer with children has a flow; text sizes to its words. */
const canFlow = computed(() => read.kind !== 'Text')
const flow = computed<Flow>(() => {
  if (read.layout === 'stack') return read.direction === 'column' ? 'column' : 'row'
  return read.layout === 'grid' ? 'grid' : 'none'
})

function setFlow(next: Flow) {
  if (next === 'row' || next === 'column') setStyles({ display: 'flex', 'flex-direction': next })
  else if (next === 'grid')
    setStyles({
      display: 'grid',
      'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
      'flex-direction': null
    })
  else setStyles({ display: 'block', 'flex-direction': null, 'grid-template-columns': null })
}

const modeOptions = (axis: 'width' | 'height') =>
  [
    { value: 'fixed', label: axis === 'width' ? 'Fixed width' : 'Fixed height' },
    { value: 'hug', label: 'Hug contents' },
    { value: 'fill', label: 'Fill container' }
  ] as const satisfies { value: SizeMode; label: string }[]

/** A fixed size is its number; a hugging or filling one says so, as Figma's field does. */
function sizeValue(axis: 'width' | 'height'): string {
  const mode = axis === 'width' ? read.widthMode : read.heightMode
  if (mode === 'hug') return 'Hug'
  if (mode === 'fill') return 'Fill'
  return axis === 'width' ? read.width : read.height
}

function setSize(axis: 'width' | 'height', value: string) {
  if (value === 'Hug' || value === 'Fill') return
  setStyle(axis, px(value))
}

/** Where the children sit along each axis, from the stack's direction. */
const placed = computed(() => {
  const normalize = (value: string | undefined): Place | null => {
    if (!value || value === 'normal' || value === 'stretch' || value === 'start')
      return 'flex-start'
    if (value === 'end') return 'flex-end'
    return value === 'flex-start' || value === 'center' || value === 'flex-end' ? value : null
  }
  const main = normalize(read.justify)
  const cross = normalize(read.items)
  return read.direction === 'row' ? { x: main, y: cross } : { x: cross, y: main }
})

const PLACES: Place[] = ['flex-start', 'center', 'flex-end']
const CELLS = PLACES.flatMap((y) => PLACES.map((x) => ({ x, y })))

function placeChildren(x: Place, y: Place) {
  const [justify, items] = read.direction === 'row' ? [x, y] : [y, x]
  setStyles({ 'justify-content': justify, 'align-items': items })
}

const perSide = shallowRef(false)
const [TOP, RIGHT, BOTTOM, LEFT] = [0, 1, 2, 3]
function pair(a: number, b: number): string {
  return read.paddings[a] === read.paddings[b] ? read.paddings[a] : 'Mixed'
}
function setPair(first: string, second: string, value: string) {
  if (value === 'Mixed') return
  setStyles({ [first]: px(value), [second]: px(value) })
}

const SIDES = [
  { side: 'left', index: LEFT, title: 'Left padding' },
  { side: 'top', index: TOP, title: 'Top padding' },
  { side: 'right', index: RIGHT, title: 'Right padding' },
  { side: 'bottom', index: BOTTOM, title: 'Bottom padding' }
] as const

function toggleClip() {
  editElement((element) => {
    if (read.clip) element.style.removeProperty('overflow')
    else element.style.setProperty('overflow', 'hidden')
  })
}

const LABEL = 'text-[0.5625rem] leading-[0.875rem] font-medium text-white/70'
</script>

<template>
  <PropSection label="Layout">
    <PropRow v-if="canFlow" label="Flow">
      <div class="col-span-2 flex">
        <PropSegments :options="[...FLOW]" :value="flow" @select="setFlow" />
      </div>
      <IconToggle
        v-if="flow === 'row'"
        label="Wrap"
        :pressed="read.wrap"
        @click="setStyle('flex-wrap', read.wrap ? null : 'wrap')"
      >
        <icon-lucide-wrap-text class="size-3.5" />
      </IconToggle>
    </PropRow>

    <PropRow label="Dimensions">
      <PropField
        :value="sizeValue('width')"
        label="Width"
        v-bind="variableField('width')"
        @commit="(v) => setSize('width', v)"
      >
        <template #icon>W</template>
        <template #trailing>
          <ModeMenu
            :options="[...modeOptions('width')]"
            :value="read.widthMode"
            label="Width sizing"
            @select="(mode) => editElement((el) => setSizeMode(el, 'width', mode))"
          />
        </template>
      </PropField>
      <PropField
        :value="sizeValue('height')"
        label="Height"
        v-bind="variableField('height')"
        @commit="(v) => setSize('height', v)"
      >
        <template #icon>H</template>
        <template #trailing>
          <ModeMenu
            :options="[...modeOptions('height')]"
            :value="read.heightMode"
            label="Height sizing"
            @select="(mode) => editElement((el) => setSizeMode(el, 'height', mode))"
          />
        </template>
      </PropField>
    </PropRow>

    <PropRow v-if="read.parentGrid" :label="['Column span', 'Row span']">
      <PropField
        :value="read.columnSpan"
        label="Column span"
        @commit="(v) => setStyle('grid-column', Number(v) > 1 ? `span ${v}` : null)"
      />
      <PropField
        :value="read.rowSpan"
        label="Row span"
        @commit="(v) => setStyle('grid-row', Number(v) > 1 ? `span ${v}` : null)"
      />
    </PropRow>

    <template v-if="flow !== 'none' && canFlow">
      <div
        class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.5rem] items-start gap-x-2 gap-y-[0.1875rem]"
      >
        <span :class="LABEL">{{ flow === 'grid' ? 'Columns' : 'Alignment' }}</span>
        <span :class="LABEL">Gap</span>
        <span />
        <PropField
          v-if="flow === 'grid'"
          :value="read.columns"
          label="Columns"
          @commit="
            (v) =>
              setStyle(
                'grid-template-columns',
                `repeat(${Math.max(1, Number(v) || 1)}, minmax(0, 1fr))`
              )
          "
        >
          <template #icon><icon-lucide-columns-3 class="size-3" /></template>
        </PropField>
        <div
          v-else
          class="grid h-[3.75rem] grid-cols-3 rounded-[0.3125rem] bg-[#383838] p-1"
          role="radiogroup"
          aria-label="Alignment"
        >
          <button
            v-for="cell in CELLS"
            :key="`${cell.x}-${cell.y}`"
            type="button"
            role="radio"
            :aria-checked="placed.x === cell.x && placed.y === cell.y"
            :aria-label="`Align ${cell.y} ${cell.x}`"
            class="group/cell grid place-items-center rounded-[0.1875rem] hover:bg-white/[0.06]"
            @click="placeChildren(cell.x, cell.y)"
          >
            <span
              class="rounded-full"
              :class="
                placed.x === cell.x && placed.y === cell.y
                  ? 'size-1.5 bg-[#0c8ce9]'
                  : 'size-[0.1875rem] bg-white/35 group-hover/cell:bg-white/70'
              "
            />
          </button>
        </div>
        <PropField
          :value="read.gap"
          label="Gap"
          v-bind="variableField('gap')"
          @commit="(v) => setStyle('gap', px(v))"
        >
          <template #icon>
            <icon-lucide-between-horizontal-start v-if="flow === 'row'" class="size-3" />
            <icon-lucide-between-vertical-start v-else class="size-3" />
          </template>
        </PropField>
        <IconToggle
          v-if="flow !== 'grid'"
          label="Space between"
          :pressed="read.justify === 'space-between'"
          @click="
            setStyle('justify-content', read.justify === 'space-between' ? null : 'space-between')
          "
        >
          <icon-lucide-align-horizontal-space-between class="size-3.5" />
        </IconToggle>
      </div>

      <PropRow label="Padding">
        <template v-if="!perSide">
          <PropField
            :value="pair(LEFT, RIGHT)"
            label="Horizontal padding"
            v-bind="pairField('padding-left', 'padding-right')"
            @commit="(v) => setPair('padding-left', 'padding-right', v)"
          >
            <template #icon><icon-lucide-move-horizontal class="size-3" /></template>
          </PropField>
          <PropField
            :value="pair(TOP, BOTTOM)"
            label="Vertical padding"
            v-bind="pairField('padding-top', 'padding-bottom')"
            @commit="(v) => setPair('padding-top', 'padding-bottom', v)"
          >
            <template #icon><icon-lucide-move-vertical class="size-3" /></template>
          </PropField>
        </template>
        <template v-else>
          <PropField
            v-for="side in SIDES.slice(0, 2)"
            :key="side.side"
            :value="read.paddings[side.index]"
            :label="side.title"
            v-bind="variableField(`padding-${side.side}`)"
            @commit="(v) => setStyle(`padding-${side.side}`, px(v))"
          >
            <template #icon>{{ side.side[0].toUpperCase() }}</template>
          </PropField>
        </template>
        <IconToggle label="Padding on each side" :pressed="perSide" @click="perSide = !perSide">
          <icon-lucide-scan class="size-3.5" />
        </IconToggle>
      </PropRow>
      <PropRow v-if="perSide">
        <PropField
          v-for="side in SIDES.slice(2)"
          :key="side.side"
          :value="read.paddings[side.index]"
          :label="side.title"
          v-bind="variableField(`padding-${side.side}`)"
          @commit="(v) => setStyle(`padding-${side.side}`, px(v))"
        >
          <template #icon>{{ side.side[0].toUpperCase() }}</template>
        </PropField>
      </PropRow>
    </template>

    <label v-if="canFlow" class="flex h-6 w-fit cursor-default items-center gap-2 text-[0.6875rem]">
      <input
        type="checkbox"
        class="size-3 accent-[#0c8ce9]"
        :checked="read.clip"
        @change="toggleClip"
      />
      Clip content
    </label>
  </PropSection>
</template>
