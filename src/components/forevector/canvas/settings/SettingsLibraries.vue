<script setup lang="ts">
/**
 * Settings › Libraries: the design systems this project builds on, broadest first (an
 * organization's, a team's, a campaign's), each a folder or address holding brand.json and
 * tokens/. This project's own values win over all of them.
 */
import { compact } from 'es-toolkit'

import { LAYER_LEVELS, type LayerLevel } from '@/app/forevector/canvas/brand/schema'
import { brand, editBrand } from '@/app/forevector/canvas/brand/store'
import { layers } from '@/app/forevector/canvas/brand/system'
import { project } from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'

import SelectField from '../fields/SelectField.vue'
import { BUTTON, CELL, inputValue, LABEL, PAGE, TABLE_ROW } from '../system/ui'

const t = fvMessages.system

const LEVEL_LABELS: Record<LayerLevel, string> = {
  org: 'Organization',
  team: 'Team',
  project: 'Project',
  campaign: 'Campaign'
}
const levelOptions = LAYER_LEVELS.map((level) => ({ value: level, label: LEVEL_LABELS[level] }))

function layerStatus(index: number): string {
  const loaded = layers.value[index]
  if (!loaded) return ''
  if (loaded.error) return loaded.error
  const variables = loaded.tokens?.sets.reduce((sum, set) => sum + set.tokens.length, 0) ?? 0
  if (!loaded.brand && !loaded.tokens) return 'Nothing found there'
  return compact([loaded.brand ? 'brand kit' : '', variables ? `${variables} variables` : '']).join(
    ', '
  )
}

function addLayer() {
  editBrand((kit) => kit.extends.push({ name: '', level: 'org', source: '' }))
}

function setLayer(
  index: number,
  change: Partial<{ name: string; level: LayerLevel; source: string }>
) {
  editBrand((kit) => Object.assign(kit.extends[index], change))
}
</script>

<template>
  <div :class="PAGE">
    <section class="flex flex-col gap-2">
      <div class="flex items-start justify-between gap-6">
        <p :class="[LABEL, 'max-w-[34rem]']">
          Design systems this project builds on, broadest first: an organization’s, then a team’s,
          then a campaign’s. Each is a folder or address with brand.json and tokens/. This project’s
          own values win over all of them.
        </p>
        <button type="button" :class="[BUTTON, 'shrink-0']" @click="addLayer">
          <icon-lucide-plus class="size-3.5" />
          {{ t.addLayer }}
        </button>
      </div>
      <div v-if="brand?.extends.length" class="flex flex-col">
        <div :class="[TABLE_ROW, LABEL, 'min-h-7 grid-cols-[7.5rem_10rem_minmax(0,1fr)_1.5rem]']">
          <span>Level</span>
          <span>{{ t.layerName }}</span>
          <span>{{ t.layerSource }}</span>
          <span />
        </div>
        <div
          v-for="(layer, index) in brand.extends"
          :key="index"
          :class="[TABLE_ROW, 'grid-cols-[7.5rem_10rem_minmax(0,1fr)_1.5rem] py-1.5']"
        >
          <SelectField
            :options="levelOptions"
            :value="layer.level"
            @select="setLayer(index, { level: $event })"
          />
          <input
            :class="CELL"
            :value="layer.name"
            :aria-label="t.layerName"
            placeholder="Acme"
            @keydown.stop
            @change="setLayer(index, { name: inputValue($event) })"
          />
          <div class="flex min-w-0 flex-col gap-0.5">
            <input
              :class="[CELL, 'font-mono']"
              :value="layer.source"
              :aria-label="t.layerSource"
              placeholder="design-system/ or https://…"
              spellcheck="false"
              @keydown.stop
              @change="setLayer(index, { source: inputValue($event) })"
            />
            <span v-if="layer.source" class="truncate text-[0.625rem] text-white/40">{{
              layerStatus(index)
            }}</span>
          </div>
          <IconButton
            :label="t.removeLayer"
            @click="editBrand((kit) => kit.extends.splice(index, 1))"
          >
            <icon-lucide-minus class="size-3.5" />
          </IconButton>
        </div>
        <div :class="[TABLE_ROW, 'grid-cols-[7.5rem_minmax(0,1fr)] py-1.5 text-[0.6875rem]']">
          <span class="text-white/50">Project</span>
          <span class="text-white/85"
            >{{ brand.name || project?.manifest.title }} (this project)</span
          >
        </div>
      </div>
    </section>
  </div>
</template>
