<script setup lang="ts">
import { matchesKeyboardEvent } from '@tanstack/hotkeys'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import { LAYER_SEARCH_KINDS, resolveEditorProfile, type LayerSearchKind } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { focusNodesOnTheirPage } from '@/app/editor/selection/focus'
import { replaceTextMatches } from '@/app/forevector/search/replace'
import { searchRowOf, steppedMatch, textMatchIds } from '@/app/forevector/search/run'
import { closeLayerSearch } from '@/app/forevector/search/state'
import { useLayerSearch } from '@/app/forevector/search/use'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import { sidebar } from '@/theme/forevector/left-pane'
import layerSearchTheme from '@/theme/forevector/search/layer-search'

import ColorReplaceDialog from './ColorReplaceDialog.vue'
import LayerSearchResults from './LayerSearchResults.vue'

/**
 * Forevector: the Layers header with Figma's Find and replace behind its search button (and
 * Mod+F): a field that finds layers by name and text layers by their words, on every page or the
 * one shown, kept to the kinds of layer ticked in its menu; the results take the layer list's
 * place until it closes. Its replace field changes the words found in the text layers chosen, or
 * in all of them, each keeping its styles, as one undo step. The menu also opens Replace color.
 * The layer list stays built and laid out underneath, so closing the search shows it at once.
 */
const t = useMessages('panels/search')
const panels = useMessages('panels')
const store = useEditorStore()
const search = useLayerSearch(store)
const { state } = search
const ui = tv(layerSearchTheme)()
const menuUI = useMenuUI({ item: 'justify-start' })

const field = useTemplateRef<HTMLInputElement>('field')
const results = useTemplateRef<InstanceType<typeof LayerSearchResults>>('results')
const colorsOpen = shallowRef(false)
const replacing = shallowRef(false)

const edits = computed(() => resolveEditorProfile(store.state).edits)
const filtered = computed(() => state.kinds.length > 0 || state.scope === 'page')

const kindLabels = computed<Record<LayerSearchKind, string>>(() => ({
  frame: t.value.kindFrame,
  group: t.value.kindGroup,
  component: t.value.kindComponent,
  instance: t.value.kindInstance,
  text: t.value.kindText,
  image: t.value.kindImage,
  shape: t.value.kindShape,
  section: t.value.kindSection
}))

const textIds = computed(() => {
  void search.version.value
  return textMatchIds(search.groups.value)
})
/** The text results Replace changes: those selected, or else the one last gone to. */
const replaceTargets = computed(() => {
  const selected = textIds.value.filter((id) => store.state.selectedIds.has(id))
  if (selected.length > 0) return selected
  const active = search.activeId.value
  return active && textIds.value.includes(active) ? [active] : []
})

const status = computed(() => {
  if (!search.active.value) return null
  if (search.matchCount.value > 0) return t.value.results(search.matchCount.value)
  return search.searching.value ? t.value.searching : null
})
const empty = computed(
  () => search.active.value && !search.searching.value && search.matchCount.value === 0
)

watch(
  () => state.open && state.focusPending,
  async (pending) => {
    if (!pending) return
    state.focusPending = false
    await nextTick()
    field.value?.focus()
    field.value?.select()
  },
  { immediate: true }
)

function toggle() {
  if (state.open) {
    closeLayerSearch(store)
    return
  }
  state.open = true
  state.focusPending = true
}

function close() {
  closeLayerSearch(store)
}

function toggleKind(kind: LayerSearchKind, on: boolean) {
  state.kinds = on ? [...state.kinds, kind] : state.kinds.filter((entry) => entry !== kind)
}

function setScope(value: unknown) {
  state.scope = value === 'page' ? 'page' : 'file'
}

/** Goes to a result: selects it and brings it into view, on its page. */
async function focusResult(id: string) {
  search.activeId.value = id
  results.value?.reveal(searchRowOf(search.groups.value, id))
  await focusNodesOnTheirPage(store, [id])
}

function step(direction: 1 | -1) {
  const next = steppedMatch(search.groups.value, search.activeId.value, direction)
  if (next) void focusResult(next.id)
}

function onFieldKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') step(event.shiftKey ? -1 : 1)
  else if (event.key === 'ArrowDown') step(1)
  else if (event.key === 'ArrowUp') step(-1)
  else if (event.key === 'Escape') close()
  // Mod+F again while typing selects what is typed, as a find field does, not the browser's find.
  else if (matchesKeyboardEvent(event, 'Mod+F')) field.value?.select()
  else return
  event.preventDefault()
}

async function replace(all: boolean) {
  if (replacing.value) return
  replacing.value = true
  try {
    await replaceTextMatches(
      store,
      search.groups.value,
      state.text,
      state.replacement,
      all ? undefined : new Set(replaceTargets.value)
    )
  } finally {
    replacing.value = false
  }
}
</script>

<template>
  <header data-test-id="layers-header" :class="sidebar.groupHeader">
    <h2 :class="sidebar.groupTitle">{{ panels.layers }}</h2>
    <IconButton
      :label="t.searchLayers"
      :active="state.open"
      toggle
      :class="sidebar.groupAction"
      data-test-id="layers-search-toggle"
      @click="toggle"
    >
      <icon-lucide-search :class="sidebar.groupActionIcon" />
    </IconButton>
  </header>
  <div :class="ui.stack()">
    <div :inert="state.open" :class="ui.layers()">
      <slot />
    </div>
    <section
      v-if="state.open"
      :class="ui.root()"
      :aria-label="t.findLabel"
      :aria-busy="search.searching.value"
      data-test-id="layer-search"
      @keydown.escape="close"
    >
      <div :class="ui.bar()">
        <div :class="ui.fieldRow()">
          <input
            ref="field"
            v-model="state.text"
            type="search"
            :class="ui.field()"
            :placeholder="t.find"
            :aria-label="t.findLabel"
            data-test-id="layer-search-field"
            @keydown.stop="onFieldKeydown"
          />
          <AppDropdownMenuRoot :modal="false">
            <DropdownMenuTrigger as-child>
              <IconButton
                :label="t.filter"
                :active="filtered"
                :class="ui.action()"
                data-test-id="layer-search-filter"
              >
                <icon-lucide-list-filter :class="ui.actionIcon()" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent
                side="bottom"
                align="end"
                :side-offset="4"
                :class="menuUI.content"
              >
                <DropdownMenuRadioGroup :model-value="state.scope" @update:model-value="setScope">
                  <DropdownMenuRadioItem value="file" :class="menuUI.item" @select.prevent>
                    <span class="flex-1">{{ t.allPages }}</span>
                    <DropdownMenuItemIndicator>
                      <icon-lucide-check :class="menuUI.icon" />
                    </DropdownMenuItemIndicator>
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="page" :class="menuUI.item" @select.prevent>
                    <span class="flex-1">{{ t.thisPage }}</span>
                    <DropdownMenuItemIndicator>
                      <icon-lucide-check :class="menuUI.icon" />
                    </DropdownMenuItemIndicator>
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator :class="menuUI.separator" />
                <DropdownMenuCheckboxItem
                  v-for="kind in LAYER_SEARCH_KINDS"
                  :key="kind"
                  :model-value="state.kinds.includes(kind)"
                  :class="menuUI.item"
                  @select.prevent
                  @update:model-value="toggleKind(kind, $event === true)"
                >
                  <span class="flex-1">{{ kindLabels[kind] }}</span>
                  <DropdownMenuItemIndicator>
                    <icon-lucide-check :class="menuUI.icon" />
                  </DropdownMenuItemIndicator>
                </DropdownMenuCheckboxItem>
                <template v-if="edits">
                  <DropdownMenuSeparator :class="menuUI.separator" />
                  <DropdownMenuItem
                    :class="menuUI.item"
                    data-test-id="layer-search-replace-colors"
                    @select="colorsOpen = true"
                  >
                    {{ t.replaceColors }}
                  </DropdownMenuItem>
                </template>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </AppDropdownMenuRoot>
          <IconButton
            v-if="edits"
            :label="t.toggleReplace"
            :active="state.replacing"
            toggle
            :class="ui.action()"
            data-test-id="layer-search-replace-toggle"
            @click="state.replacing = !state.replacing"
          >
            <icon-lucide-replace :class="ui.actionIcon()" />
          </IconButton>
          <IconButton
            :label="t.closeSearch"
            :class="ui.action()"
            data-test-id="layer-search-close"
            @click="close"
          >
            <icon-lucide-x :class="ui.actionIcon()" />
          </IconButton>
        </div>
        <template v-if="edits && state.replacing">
          <input
            v-model="state.replacement"
            type="text"
            :class="ui.field()"
            :placeholder="t.replaceWith"
            :aria-label="t.replaceWithLabel"
            data-test-id="layer-search-replacement"
            @keydown.stop
            @keydown.enter.prevent="replace(false)"
            @keydown.escape="close"
          />
          <div :class="ui.replaceActions()">
            <AppButton
              size="xs"
              variant="outline"
              :disabled="replaceTargets.length === 0 || replacing"
              data-test-id="layer-search-replace"
              @click="replace(false)"
            >
              {{ t.replace }}
            </AppButton>
            <AppButton
              size="xs"
              variant="outline"
              :disabled="textIds.length === 0 || search.searching.value || replacing"
              data-test-id="layer-search-replace-all"
              @click="replace(true)"
            >
              {{ t.replaceAll }}
            </AppButton>
          </div>
        </template>
      </div>
      <div v-if="status" :class="ui.status()">
        <span :class="ui.statusText()" data-test-id="layer-search-status" aria-live="polite">
          {{ status }}
        </span>
        <IconButton
          :label="t.previousResult"
          :disabled="search.matchCount.value === 0"
          data-test-id="layer-search-previous"
          @click="step(-1)"
        >
          <icon-lucide-chevron-up :class="ui.actionIcon()" />
        </IconButton>
        <IconButton
          :label="t.nextResult"
          :disabled="search.matchCount.value === 0"
          data-test-id="layer-search-next"
          @click="step(1)"
        >
          <icon-lucide-chevron-down :class="ui.actionIcon()" />
        </IconButton>
      </div>
      <p v-if="empty" :class="ui.empty()" data-test-id="layer-search-empty">{{ t.noResults }}</p>
      <LayerSearchResults
        v-else
        ref="results"
        :search="search"
        @step="step"
        @focus-result="focusResult"
        @close="close"
      />
    </section>
  </div>
  <ColorReplaceDialog v-model:open="colorsOpen" />
</template>
