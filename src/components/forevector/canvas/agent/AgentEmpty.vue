<script setup lang="ts">
/**
 * A new chat: "What's next?" and a few kinds of work, each opening to requests to start from.
 * Resting on one shows its whole prompt in the prompt box; a click sends it. One kind is open at
 * a time. Without the bridge, a line says that sending copies a command instead.
 */
import { onBeforeUnmount, shallowRef, type Component } from 'vue'
import IconImage from '~icons/lucide/image'
import IconLayout from '~icons/lucide/layout-template'
import IconPolish from '~icons/lucide/paintbrush'
import IconCopy from '~icons/lucide/type'

import { bridge, bridgeCommand } from '@/app/forevector/canvas/brand/ask'
import type { TaskKind } from '@/app/forevector/canvas/brand/schema'
import { fvMessages } from '@/app/forevector/messages'

const emit = defineEmits<{
  preview: [prompt: string | null]
  pick: [suggestion: { prompt: string; kind: TaskKind }]
}>()
const t = fvMessages.agent

const GROUPS: { id: keyof typeof t.groups; kind: TaskKind; icon: Component }[] = [
  { id: 'polish', kind: 'design', icon: IconPolish },
  { id: 'generate', kind: 'design', icon: IconLayout },
  { id: 'copy', kind: 'copy', icon: IconCopy },
  { id: 'images', kind: 'images', icon: IconImage }
]

const open = shallowRef<string | null>(null)
// Leaving with the pointer on a suggestion (a chat started, the pane changed) clears its preview.
onBeforeUnmount(() => emit('preview', null))
</script>

<template>
  <section class="flex flex-col gap-2 pt-4 pb-6">
    <h3 class="text-[0.9375rem] leading-[1.5625rem] font-[550] text-white">{{ t.whatsNext }}</h3>
    <p v-if="!bridge" class="text-[0.6875rem] leading-4 text-white/60">
      {{ t.noBridge(bridgeCommand) }}
    </p>
    <div
      v-for="group in GROUPS"
      :key="group.id"
      class="rounded-[0.8125rem] border"
      :class="open === group.id ? 'border-[#394360] bg-[#32394d]' : 'border-[#444444]'"
    >
      <button
        type="button"
        class="flex h-10 w-full items-center gap-2 rounded-[0.8125rem] p-2 text-start text-[0.8125rem] leading-[1.375rem]"
        :class="open === group.id ? 'text-[#7CC4F8]' : 'text-white/90 hover:bg-white/[0.04]'"
        :aria-expanded="open === group.id"
        @click="open = open === group.id ? null : group.id"
      >
        <component :is="group.icon" class="size-4 shrink-0" aria-hidden="true" />
        <span class="min-w-0 flex-1 truncate">{{ t.groups[group.id].title }}</span>
        <icon-lucide-chevron-down
          class="size-4 shrink-0 transition-transform"
          :class="open === group.id && 'rotate-180'"
          aria-hidden="true"
        />
      </button>
      <div v-if="open === group.id" class="flex flex-wrap gap-1.5 px-2 pb-2">
        <button
          v-for="item in t.groups[group.id].items"
          :key="item.label"
          type="button"
          class="h-6 rounded-[0.3125rem] border border-white/[0.14] px-2 text-[0.6875rem] leading-4 text-white/90 hover:bg-white/10"
          @pointerenter="emit('preview', item.prompt)"
          @pointerleave="emit('preview', null)"
          @focus="emit('preview', item.prompt)"
          @blur="emit('preview', null)"
          @click="(emit('preview', null), emit('pick', { prompt: item.prompt, kind: group.kind }))"
        >
          {{ item.label }}
        </button>
      </div>
    </div>
  </section>
</template>
