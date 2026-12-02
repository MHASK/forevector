<script setup lang="ts">
/**
 * The design system, full size where the canvas sits (the artboards stay loaded underneath, so
 * checks and agents still see them): a toolbar naming the page, and the page itself. With nothing
 * set up yet it offers to start from the canvas, start empty, or import a Tokens Studio file.
 */
import { computed, defineAsyncComponent, shallowRef, type Component } from 'vue'

import { brand, brandError, brandMissing } from '@/app/forevector/canvas/brand/store'
import { systemTokens } from '@/app/forevector/canvas/brand/system'
import { editTokens, tokens, tokensError } from '@/app/forevector/canvas/brand/token/store'
import {
  collections,
  removeCollection,
  renameCollection
} from '@/app/forevector/canvas/brand/variables'
import {
  startSystem,
  systemCollection,
  systemGroup,
  systemPage,
  type SystemPage
} from '@/app/forevector/canvas/brand/workspace'
import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'

import { vSelectOnMount } from './select-on-mount'
import SystemImport from './SystemImport.vue'
import SystemVariables from './SystemVariables.vue'
import { BUTTON, PRIMARY } from './ui'

const t = fvMessages.system

const PAGES: Record<SystemPage, Component> = {
  variables: SystemVariables,
  styles: defineAsyncComponent(() => import('./SystemStyles.vue')),
  components: defineAsyncComponent(() => import('./SystemComponents.vue'))
}

// Only once the kit is known to be missing: while it loads, the setup offer would flash.
const empty = computed(() => brandMissing.value && !brand.value && !systemTokens.value)
const collection = computed(() => {
  const all = systemTokens.value ? collections(systemTokens.value) : []
  return all.find((each) => each.name === systemCollection.value) ?? all[0]
})
/** A collection is the project's own (renamable) unless all its sets come from a layer. */
const ownCollection = computed(() =>
  tokens.value?.sets.some(
    (set) =>
      set.name === collection.value?.name || set.name.startsWith(`${collection.value?.name}/`)
  )
)

const query = shallowRef('')
const renaming = shallowRef(false)
function startRename() {
  if (ownCollection.value) renaming.value = true
}
function commitRename(event: Event) {
  const open = collection.value
  const name = (event.target as HTMLInputElement).value.trim()
  renaming.value = false
  if (!open || !name || name === open.name) return
  editTokens((store) => renameCollection(store, open, name))
  systemCollection.value = name
}
function deleteCollection() {
  const open = collection.value
  if (!open) return
  editTokens((store) => removeCollection(store, open))
  systemCollection.value = ''
}

const title = computed(() => {
  if (systemPage.value !== 'variables') return t.pages[systemPage.value]
  return collection.value?.name ?? t.pages.variables
})
</script>

<template>
  <section
    class="absolute inset-0 z-30 flex flex-col bg-[#2c2c2c] text-white/90"
    :aria-label="t.title"
  >
    <header
      v-if="systemPage !== 'components'"
      class="flex h-10 shrink-0 items-center gap-2 border-b border-[#444] ps-4 pe-2"
    >
      <input
        v-if="renaming"
        v-select-on-mount
        class="h-6 w-56 rounded-[0.3125rem] bg-[#383838] px-2 text-[0.75rem] font-semibold text-white outline outline-1 outline-[#0c8ce9]"
        :value="collection?.name"
        :aria-label="t.collectionName"
        @keydown.stop
        @keydown.enter="commitRename"
        @keydown.escape="renaming = false"
        @blur="commitRename"
      />
      <h2
        v-else
        class="truncate text-[0.75rem] font-semibold"
        @dblclick="systemPage === 'variables' && startRename()"
      >
        {{ title }}
        <span v-if="systemPage === 'variables' && systemGroup" class="font-normal text-white/50">
          / {{ systemGroup }}
        </span>
      </h2>
      <template v-if="systemPage === 'variables' && collection">
        <div
          class="ms-auto flex h-6 w-52 items-center gap-1.5 rounded-[0.3125rem] bg-[#383838] px-2 focus-within:outline focus-within:outline-1 focus-within:outline-[#0c8ce9]"
        >
          <icon-lucide-search class="size-3 shrink-0 text-white/45" />
          <input
            v-model="query"
            class="min-w-0 flex-1 bg-transparent text-[0.6875rem] text-white outline-none placeholder:text-white/35"
            :placeholder="t.search"
            :aria-label="t.search"
            @keydown.stop
          />
        </div>
        <IconButton
          v-if="ownCollection"
          :label="`Delete collection ${collection.name}`"
          @click="deleteCollection"
        >
          <icon-lucide-trash-2 class="size-3.5" />
        </IconButton>
      </template>
    </header>

    <p
      v-if="tokensError || brandError"
      class="flex h-8 shrink-0 items-center gap-2 border-b border-white/[0.07] bg-[#f24822]/10 px-4 text-[0.6875rem] text-[#ff8a70]"
      role="alert"
    >
      <icon-lucide-triangle-alert class="size-3.5 shrink-0" />
      Could not save or read the design system: {{ tokensError || brandError }}
    </p>
    <div
      v-if="empty"
      class="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center"
    >
      <h3 class="text-[0.8125rem] font-semibold">Set up this project’s design system</h3>
      <p class="max-w-[26rem] text-[0.6875rem] leading-4 text-white/55">
        Variables, styles and components for your team and its agents. Start from the colors and
        type already on the canvas, start empty, or bring in a Tokens Studio file.
      </p>
      <div class="mt-1 flex items-center gap-2">
        <button type="button" :class="PRIMARY" @click="startSystem(true)">
          Start from this canvas
        </button>
        <button type="button" :class="[BUTTON, 'bg-white/[0.06]']" @click="startSystem(false)">
          Start empty
        </button>
        <SystemImport />
      </div>
    </div>
    <div
      v-else
      class="flex min-h-0 flex-1 flex-col"
      :class="systemPage === 'components' ? 'overflow-hidden' : 'overflow-auto'"
    >
      <component :is="PAGES[systemPage]" v-bind="systemPage === 'variables' ? { query } : {}" />
    </div>
  </section>
</template>
