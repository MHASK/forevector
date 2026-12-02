<script setup lang="ts">
import { fvMessages } from '@/app/forevector/messages'
/**
 * The file's local styles, as Figma UI3 lists them in the right panel with nothing selected
 * (research/figma-design-panel.md at the Forevector root): a secondary label per kind on a 32px
 * row, then a 30px row per style with its 16px swatch or "Ag", text styles followed by their size
 * and line height. A name with slashes sits under its folder, which stays open: Forevector draws
 * no accordions.
 */
import type { LocalStyleGroup } from '@/app/forevector/styles'

const { groups } = defineProps<{ groups: readonly LocalStyleGroup[] }>()

const t = fvMessages.design
const KIND_LABELS = {
  text: t.textStyles,
  fill: t.colorStyles,
  effect: t.effectStyles,
  grid: t.gridStyles
} as const
</script>

<template>
  <div
    v-for="group in groups"
    :key="group.kind"
    data-test-id="fv-style-group"
    :data-style-kind="group.kind"
  >
    <h4 class="flex h-8 items-center ps-4 pe-2 text-2xs leading-4 font-medium text-muted">
      {{ KIND_LABELS[group.kind] }}
    </h4>
    <ul class="flex flex-col">
      <template v-for="folder in group.folders" :key="folder.name">
        <li
          v-if="folder.name"
          class="flex h-7.5 min-w-0 items-center ps-10 pe-2 text-2xs leading-4 text-surface"
        >
          <span class="truncate">{{ folder.name }}</span>
        </li>
        <li
          v-for="style in folder.rows"
          :key="style.id"
          class="flex h-7.5 min-w-0 items-center gap-2 ps-4 pe-2 text-2xs leading-4 text-surface data-[in-folder]:ps-10"
          :data-in-folder="folder.name ? '' : undefined"
        >
          <span
            v-if="group.kind === 'fill'"
            class="size-4 shrink-0 rounded-full ring-1 ring-surface/10 ring-inset"
            :style="{ background: style.swatch ?? 'transparent' }"
            aria-hidden="true"
          />
          <span
            v-else-if="group.kind === 'text'"
            class="flex size-4 shrink-0 items-center justify-center font-semibold"
            aria-hidden="true"
            >Ag</span
          >
          <icon-lucide-circle-dashed
            v-else-if="group.kind === 'effect'"
            class="size-4 shrink-0 text-muted"
            aria-hidden="true"
          />
          <icon-lucide-layout-grid v-else class="size-4 shrink-0 text-muted" aria-hidden="true" />
          <span class="truncate">{{ style.leaf }}</span>
          <span v-if="style.metrics" class="shrink-0 text-muted">· {{ style.metrics }}</span>
        </li>
      </template>
    </ul>
  </div>
</template>
