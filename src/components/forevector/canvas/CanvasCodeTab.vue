<script setup lang="ts">
/**
 * The Code tab: the selected element's own CSS, then what it inherits and from which ancestor, as
 * a browser's inspector shows it.
 */
import { computed } from 'vue'

import {
  cssColorToHex,
  inheritedRules,
  layerDetail,
  layerKind,
  ownRules
} from '@/app/forevector/canvas/inspect'
import { revision, selectedElement } from '@/app/forevector/canvas/state'

const code = computed(() => {
  void revision.value
  const element = selectedElement.value
  if (!element) return null
  const text = (element.textContent ?? '').replaceAll(/\s+/g, ' ').trim()
  return {
    tag: element.localName,
    text: text.length > 34 ? `${text.slice(0, 34)}…` : text,
    own: ownRules(element),
    inherited: inheritedRules(element).map((block) => ({
      kind: layerKind(block.from),
      label: block.from.classList[0]
        ? `.${block.from.classList[0]}`
        : layerDetail(block.from) || block.from.localName,
      declarations: block.declarations
    }))
  }
})

function swatch(value: string): string | null {
  if (value.startsWith('#')) return value
  return cssColorToHex(value)
}
</script>

<template>
  <div
    v-if="code"
    class="border-t border-white/[0.07] px-3 py-3 font-mono text-[0.71875rem] leading-[1.125rem]"
  >
    <p class="mb-2 truncate text-white/45">
      &lt;{{ code.tag }}&gt; <span v-if="code.text">“{{ code.text }}”</span>
    </p>
    <div v-for="(block, index) in code.own" :key="index" class="mb-3">
      <p v-if="block.selector" class="text-white/45">{{ block.selector }} {</p>
      <p
        v-for="declaration in block.declarations"
        :key="declaration.property"
        :class="block.selector && 'ps-3'"
        class="break-all text-white/85"
      >
        {{ declaration.property }}: {{ declaration.value }};
      </p>
      <p v-if="block.selector" class="text-white/45">}</p>
    </div>
    <p v-if="code.own.length === 0" class="mb-3 text-white/45">No styles of its own</p>
    <div v-for="(block, index) in code.inherited" :key="`i${index}`" class="mb-2 font-sans">
      <p
        class="flex items-center gap-1 border-b border-white/[0.07] pb-1 text-[0.75rem] text-white/70"
      >
        From <span class="text-white/45">{{ block.kind }}</span>
        <span class="truncate text-white/85">{{ block.label }}</span>
      </p>
      <div
        v-for="declaration in block.declarations"
        :key="declaration.property"
        class="flex min-h-7 items-center gap-2 text-[0.75rem]"
      >
        <span class="w-[6.5rem] shrink-0 font-mono text-white/55">{{ declaration.property }}</span>
        <span
          v-if="swatch(declaration.value)"
          class="size-3.5 shrink-0 rounded-[0.1875rem] border border-white/15"
          :style="{ background: swatch(declaration.value) ?? undefined }"
        />
        <span class="truncate font-mono text-white/85">{{ declaration.value }}</span>
      </div>
    </div>
  </div>
</template>
