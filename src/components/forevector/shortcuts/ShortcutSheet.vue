<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { filterShortcutSections, shortcutSheetOpen } from '@/app/forevector/shortcuts/sheet'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import theme from '@/theme/forevector/shortcut-sheet'

import { useShortcutSheet } from './useShortcutSheet'

const menu = useMessages('menu')
const common = useMessages('common')
const ui = tv(theme)()
const { sections, groupLabels } = useShortcutSheet()
const query = shallowRef('')
const shown = computed(() =>
  shortcutSheetOpen.value
    ? filterShortcutSections(sections.value, query.value, (group) => groupLabels.value[group])
    : []
)
const search = useTemplateRef<{ focus: () => void }>('search')

watch(
  shortcutSheetOpen,
  async (open) => {
    if (!open) return
    query.value = ''
    await nextTick()
    search.value?.focus()
  },
  { immediate: true }
)

function close() {
  shortcutSheetOpen.value = false
}
</script>

<template>
  <!-- Forevector: the keyboard shortcuts sheet, the reference's Hotkeys sheet, which ⌃⇧? and
       Help › Keyboard shortcuts open (app/forevector/shortcuts/sheet). It floats beside the work
       and stays until closed; Escape in it closes it. -->
  <section
    v-if="shortcutSheetOpen"
    role="dialog"
    :aria-label="menu.keyboardShortcuts"
    :class="ui.root()"
    data-test-id="shortcut-sheet"
    @keydown.esc.stop.prevent="close"
  >
    <header :class="ui.header()">
      <h2 :class="ui.title()">{{ menu.keyboardShortcuts }}</h2>
      <IconButton :label="common.close" data-test-id="shortcut-sheet-close" @click="close">
        <icon-lucide-x class="size-3.5" />
      </IconButton>
    </header>
    <div :class="ui.search()">
      <AppInput
        ref="search"
        v-model="query"
        type="search"
        :ui="{ input: ui.searchInput() }"
        :placeholder="menu.shortcutSheetSearch"
        :aria-label="menu.shortcutSheetSearch"
        data-test-id="shortcut-sheet-search"
      >
        <template #leading><icon-lucide-search :class="ui.searchIcon()" /></template>
      </AppInput>
    </div>
    <div :class="ui.list()">
      <section
        v-for="section in shown"
        :key="section.group"
        :class="ui.group()"
        :aria-label="groupLabels[section.group]"
        data-test-id="shortcut-sheet-group"
      >
        <h3 :class="ui.groupLabel()">{{ groupLabels[section.group] }}</h3>
        <div
          v-for="row in section.rows"
          :key="row.id"
          :class="ui.row()"
          :data-shortcut-id="row.id"
          data-test-id="shortcut-sheet-row"
        >
          <span :class="ui.label()">{{ row.label }}</span>
          <kbd :class="ui.key()">{{ row.keys }}</kbd>
        </div>
      </section>
      <p v-if="shown.length === 0" :class="ui.empty()">{{ menu.shortcutSheetEmpty }}</p>
    </div>
  </section>
</template>
