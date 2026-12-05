<script setup lang="ts">
import { computed } from 'vue'

import type { GpuSceneStatus } from '@/app/forevector/renderer/gpu-scene'

const { status } = defineProps<{ status: GpuSceneStatus }>()

const ms = (value: number | null | undefined) =>
  value === null || value === undefined ? '–' : value.toFixed(1)

function mode(s: GpuSceneStatus): string {
  if (!s.drawing) return `classic: ${s.reason ?? ''}`
  return s.frame?.tileMode ? 'tiles' : 'live'
}

const lines = computed(() => {
  const s = status
  const f = s.frame
  const m = s.memory
  const head = `${s.backend ?? 'gpu'} · ${mode(s)}`
  if (!f || !s.drawing) return [head]
  const show = s.lastShow
  const edit = s.lastEdit
  const rebuilt = s.lastRebuild
  return [
    head,
    `cpu ${ms(f.cpuMs)} · encode ${ms(f.encodeMs)} · gpu ${ms(s.gpuMs)}`,
    `text ${ms(f.textMs)} (${f.textLaidOut}) · islands ${ms(f.islandMs)} (${f.islandRasters}) · masks ${f.maskRasters}`,
    `chunks ${f.visibleChunks} · instances ${f.liveCost} · draws ${f.draws} · passes ${f.passes}`,
    f.pending
      ? `pending · deferred ${f.buildsDeferred} · masks ${f.rasterMissing} · islands ${f.islandsMissing}`
      : 'settled',
    show ? `build ${ms(show.ms)} · nodes ${show.nodes} · islands ${show.islands}` : '',
    edit ? `edit ${edit.done} ${ms(edit.ms)} · chunks ${edit.chunks}` : '',
    rebuilt ? `rebuilt ${ms(rebuilt.ms)}: ${rebuilt.reason ?? ''}` : '',
    s.missed > 0 ? `missed changes ${s.missed}` : '',
    m
      ? `gpu ${m.allocatedMB}/${m.budgetMB} MB · pool ${m.poolUsedMB} MB · tiles ${m.tiles}/${m.cacheSlots}`
      : ''
  ].filter((line) => line !== '')
})
</script>

<template>
  <div
    data-test-id="gpu-scene-overlay"
    class="pointer-events-none absolute bottom-2 inset-s-2 z-10 rounded bg-black/70 px-2 py-1 font-mono text-2xs leading-4 whitespace-pre text-white"
  >
    <div v-for="(line, index) in lines" :key="index">{{ line }}</div>
  </div>
</template>
