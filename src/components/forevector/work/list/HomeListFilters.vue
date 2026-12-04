<script setup lang="ts">
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { monogram } from '@/app/forevector/work/monogram'
import {
  ARCHIVED_FILTERS,
  HOME_LIST_COLUMNS,
  HOME_LIST_SORTS,
  toggled,
  type ArchivedFilter,
  type HomeListColumn,
  type HomeListFilter,
  type HomeListSort,
  type HomeProject
} from '@/app/home/files/model'
import type { HomeMember } from '@/app/home/files/use'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu, useMenuUI } from '@/components/ui/menu/menu'
import listTheme from '@/theme/forevector/work/list'

/**
 * Forevector: the filters on Home's list, Aura's (aura-shell `components/ui/cloud-home.tsx:200-323`):
 * whose files, which projects, whether archived files show, the order, and which columns a row
 * shows, each a small ghost button that opens its menu. The teammate filter shows only with
 * teammates to pick, signed in to a team server.
 */
const { members, projects } = defineProps<{
  members: readonly HomeMember[]
  projects: readonly HomeProject[]
}>()
const filter = defineModel<HomeListFilter>('filter', { required: true })
const sort = defineModel<HomeListSort>('sort', { required: true })
const display = defineModel<HomeListColumn[]>('display', { required: true })

const t = useMessages('work/home')
const ui = tv(listTheme)()
const menuUI = useMenuUI()
// A checked row: the check at its start; a teammate's or project's with its face or folder.
const checkItem = menu().item({ class: ui.checkItem() })
const pickItem = menu().item({ justify: 'start', class: [ui.checkItem(), 'gap-2'] })

const owners = computed(() => {
  const picked = filter.value.owners
  if (picked.length === 0) return t.value.byAnyone
  const first = picked[0]
  if (picked.length === 1 && first !== undefined)
    return t.value.byPerson({ name: members.find((member) => member.id === first)?.name ?? '' })
  return t.value.byPeople(picked.length)
})
const inProjects = computed(() => {
  const picked = filter.value.projects
  if (picked.length === 0) return t.value.inAllProjects
  const first = picked[0]
  if (picked.length === 1 && first !== undefined)
    return t.value.inProject({
      name: projects.find((project) => project.id === first)?.name ?? ''
    })
  return t.value.inProjects(picked.length)
})
const archivedLabels = computed<Record<ArchivedFilter, string>>(() => ({
  active: t.value.hidingArchived,
  all: t.value.showingAll,
  archived: t.value.onlyArchived
}))
const sortLabels = computed<Record<HomeListSort, string>>(() => ({
  lastActive: t.value.sortLastActive,
  created: t.value.sortNewest,
  name: t.value.sortName,
  project: t.value.sortProject
}))
const columnLabels = computed<Record<HomeListColumn, string>>(() => ({
  openWork: t.value.columnOpenWork,
  project: t.value.columnProject,
  projectIcon: t.value.columnProjectIcon,
  owner: t.value.columnOwner,
  lastActive: t.value.columnLastActive
}))
</script>

<template>
  <div :class="ui.filters()">
    <AppDropdownMenuRoot v-if="members.length" :modal="false">
      <DropdownMenuTrigger as-child>
        <AppButton
          variant="ghost"
          size="sm"
          :class="ui.filter()"
          :aria-label="t.filterByTeammate"
          data-test-id="home-list-owners"
        >
          <icon-lucide-users :class="ui.filterIcon()" />
          <span :class="ui.filterLabel()">{{ owners }}</span>
          <icon-lucide-chevron-down :class="ui.filterChevron()" />
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          align="start"
          :side-offset="4"
          :class="[menuUI.content, ui.menuWide()]"
        >
          <DropdownMenuCheckboxItem
            :model-value="filter.owners.length === 0"
            :class="checkItem"
            @update:model-value="filter = { ...filter, owners: [] }"
          >
            <span :class="ui.checkMark()">
              <DropdownMenuItemIndicator
                ><icon-lucide-check :class="ui.checkIcon()"
              /></DropdownMenuItemIndicator>
            </span>
            {{ t.anyone }}
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            v-for="member in members"
            :key="member.id"
            :model-value="filter.owners.includes(member.id)"
            :class="pickItem"
            @select.prevent
            @update:model-value="filter = { ...filter, owners: toggled(filter.owners, member.id) }"
          >
            <span :class="ui.checkMark()">
              <DropdownMenuItemIndicator
                ><icon-lucide-check :class="ui.checkIcon()"
              /></DropdownMenuItemIndicator>
            </span>
            <span :class="ui.menuFace({ color: member.color })">
              <img
                v-if="member.image"
                :src="member.image"
                alt=""
                draggable="false"
                :class="ui.faceImage()"
              />
              <template v-else>{{ monogram(member.name) }}</template>
            </span>
            {{ member.name }}
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>

    <AppDropdownMenuRoot :modal="false">
      <DropdownMenuTrigger as-child>
        <AppButton
          variant="ghost"
          size="sm"
          :class="ui.filter()"
          :aria-label="t.filterProject"
          data-test-id="home-list-projects"
        >
          <icon-lucide-folder :class="ui.filterIcon()" />
          <span :class="ui.filterLabel()">{{ inProjects }}</span>
          <icon-lucide-chevron-down :class="ui.filterChevron()" />
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          align="start"
          :side-offset="4"
          :class="[menuUI.content, ui.menuWide()]"
        >
          <DropdownMenuCheckboxItem
            :model-value="filter.projects.length === 0"
            :class="checkItem"
            @update:model-value="filter = { ...filter, projects: [] }"
          >
            <span :class="ui.checkMark()">
              <DropdownMenuItemIndicator
                ><icon-lucide-check :class="ui.checkIcon()"
              /></DropdownMenuItemIndicator>
            </span>
            {{ t.allProjects }}
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            v-for="project in projects"
            :key="project.id"
            :model-value="filter.projects.includes(project.id)"
            :class="pickItem"
            @select.prevent
            @update:model-value="
              filter = { ...filter, projects: toggled(filter.projects, project.id) }
            "
          >
            <span :class="ui.checkMark()">
              <DropdownMenuItemIndicator
                ><icon-lucide-check :class="ui.checkIcon()"
              /></DropdownMenuItemIndicator>
            </span>
            <icon-lucide-folder :class="ui.projectIcon()" />
            <span :class="ui.projectName()">{{ project.name }}</span>
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>

    <AppDropdownMenuRoot :modal="false">
      <DropdownMenuTrigger as-child>
        <AppButton
          variant="ghost"
          size="sm"
          :class="ui.filter()"
          :aria-label="t.archivedFiles"
          data-test-id="home-list-archived"
        >
          <icon-lucide-archive :class="ui.filterIcon()" />
          <span :class="ui.filterLabel()">{{ archivedLabels[filter.archived] }}</span>
          <icon-lucide-chevron-down :class="ui.filterChevron()" />
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent align="end" :side-offset="4" :class="menuUI.content">
          <DropdownMenuItem
            v-for="choice in ARCHIVED_FILTERS"
            :key="choice"
            :class="menuUI.item"
            @select="filter = { ...filter, archived: choice }"
          >
            {{ archivedLabels[choice] }}
            <icon-lucide-check v-if="filter.archived === choice" :class="ui.chosen()" />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>

    <AppDropdownMenuRoot :modal="false">
      <DropdownMenuTrigger as-child>
        <AppButton
          variant="ghost"
          size="sm"
          :class="ui.filter()"
          :aria-label="t.sortFiles"
          data-test-id="home-list-sort"
        >
          <icon-lucide-arrow-down-up :class="ui.filterIcon()" />
          <span :class="ui.filterLabel()">{{ sortLabels[sort] }}</span>
          <icon-lucide-chevron-down :class="ui.filterChevron()" />
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent align="end" :side-offset="4" :class="menuUI.content">
          <DropdownMenuItem
            v-for="choice in HOME_LIST_SORTS"
            :key="choice"
            :class="menuUI.item"
            @select="sort = choice"
          >
            {{ sortLabels[choice] }}
            <icon-lucide-check v-if="sort === choice" :class="ui.chosen()" />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>

    <AppDropdownMenuRoot :modal="false">
      <DropdownMenuTrigger as-child>
        <AppButton
          variant="ghost"
          size="sm"
          :class="ui.filter()"
          :aria-label="t.displayColumns"
          data-test-id="home-list-display"
        >
          <icon-lucide-sliders-horizontal :class="ui.filterIcon()" />
          <span :class="ui.filterLabel()">{{ t.display }}</span>
          <icon-lucide-chevron-down :class="ui.filterChevron()" />
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent align="end" :side-offset="4" :class="menuUI.content">
          <DropdownMenuCheckboxItem
            v-for="column in HOME_LIST_COLUMNS"
            :key="column"
            :model-value="display.includes(column)"
            :class="checkItem"
            @select.prevent
            @update:model-value="display = toggled(display, column)"
          >
            <span :class="ui.checkMark()">
              <DropdownMenuItemIndicator
                ><icon-lucide-check :class="ui.checkIcon()"
              /></DropdownMenuItemIndicator>
            </span>
            {{ columnLabels[column] }}
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
  </div>
</template>
