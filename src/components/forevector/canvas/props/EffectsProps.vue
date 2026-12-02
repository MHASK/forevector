<script setup lang="ts">
/**
 * Effects, as Figma's: empty until one is added, then the shadow's row, which opens its X, Y,
 * blur, spread and color, and a button that removes it. Written as the element's box shadow.
 */
import { computed, shallowRef, useTemplateRef } from 'vue'

import { DEFAULT_SHADOW, parseShadow, shadowCSS, type Shadow } from '@/app/forevector/canvas/props'
import type { ElementReading } from '@/app/forevector/canvas/read'
import { scan, setStyle } from '@/app/forevector/canvas/state'

import ColorField from '../fields/ColorField.vue'
import IconToggle from '../fields/IconToggle.vue'
import PanelPopover from '../fields/PanelPopover.vue'
import PropField from '../fields/PropField.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'
import PropSegments from '../fields/PropSegments.vue'

const { read } = defineProps<{ read: ElementReading }>()

const shadow = computed(() => parseShadow(read.shadow))
const open = shallowRef(false)
const row = useTemplateRef<HTMLElement>('row')

function change(part: Partial<Shadow>) {
  const current = shadow.value ?? DEFAULT_SHADOW
  setStyle('box-shadow', shadowCSS({ ...current, ...part }))
}

function number(key: 'x' | 'y' | 'blur' | 'spread', value: string) {
  const parsed = Number.parseFloat(value)
  if (Number.isFinite(parsed)) change({ [key]: key === 'blur' ? Math.max(0, parsed) : parsed })
}

const KINDS = [
  { value: 'drop', title: 'Drop shadow', label: 'Drop' },
  { value: 'inner', title: 'Inner shadow', label: 'Inner' }
] as const
</script>

<template>
  <PropSection label="Effects" :empty="!shadow">
    <template #actions>
      <IconToggle v-if="!shadow" label="Add effect" @click="change({})">
        <icon-lucide-plus class="size-3.5" />
      </IconToggle>
    </template>
    <PropRow v-if="shadow">
      <button
        ref="row"
        type="button"
        class="col-span-2 flex h-6 items-center gap-2 rounded-[0.3125rem] bg-[#383838] ps-1.5 pe-2 text-start text-[0.6875rem] outline outline-1 -outline-offset-1 outline-transparent hover:outline-[#444]"
        :class="open && 'outline-[#0c8ce9]'"
        @click="open = !open"
      >
        <icon-lucide-sun-dim class="size-3.5 text-white/80" />
        {{ shadow.inset ? 'Inner shadow' : 'Drop shadow' }}
      </button>
      <IconToggle label="Remove effect" @click="setStyle('box-shadow', null)">
        <icon-lucide-minus class="size-3.5" />
      </IconToggle>
      <PanelPopover v-model:open="open" :anchor="row" :width="240">
        <div class="flex flex-col gap-[0.4375rem] px-3 pt-1 pb-2">
          <div class="flex">
            <PropSegments
              :options="[...KINDS]"
              :value="shadow.inset ? 'inner' : 'drop'"
              @select="(kind) => change({ inset: kind === 'inner' })"
            />
          </div>
          <PropRow :label="['Position', '']">
            <PropField :value="String(shadow.x)" label="X" @commit="(v) => number('x', v)">
              <template #icon>X</template>
            </PropField>
            <PropField :value="String(shadow.y)" label="Y" @commit="(v) => number('y', v)">
              <template #icon>Y</template>
            </PropField>
          </PropRow>
          <PropRow :label="['Blur', 'Spread']">
            <PropField :value="String(shadow.blur)" label="Blur" @commit="(v) => number('blur', v)">
              <template #icon><icon-lucide-droplet class="size-3" /></template>
            </PropField>
            <PropField
              :value="String(shadow.spread)"
              label="Spread"
              @commit="(v) => number('spread', v)"
            >
              <template #icon><icon-lucide-expand class="size-3" /></template>
            </PropField>
          </PropRow>
          <PropRow label="Color">
            <ColorField
              class="col-span-2"
              :value="shadow.color"
              :theme="scan.colors"
              @commit="(v) => change({ color: v ?? '#00000040' })"
            />
          </PropRow>
        </div>
      </PanelPopover>
    </PropRow>
  </PropSection>
</template>
