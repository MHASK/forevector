<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { ALL_PROJECTS, type HomeProject } from '@/app/home/files/model'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu } from '@/components/ui/menu/menu'
import boardTheme from '@/theme/forevector/work/board'

/**
 * Forevector: the Board's project tabs, Aura's (aura-shell `components/ui/workspace-dashboard.tsx:74-107`):
 * every project, then the first five in the order their files come, each wearing the folder, and the rest under More.
 */
const { projects, current, limit } = defineProps<{
  projects: readonly HomeProject[]
  current: string
  limit: number
}>()
const picked = defineModel<string | null>({ required: true })

const t = useMessages('work/home')
const ui = tv(boardTheme)()
const menuUI = menu()
const tabs = computed(() => [
  { id: ALL_PROJECTS, name: t.value.allProjects },
  ...projects.slice(0, limit)
])
const rest = computed(() => projects.slice(limit))
</script>

<template>
  <nav :class="ui.projects()" :aria-label="t.boardProjects">
    <div role="tablist" :class="ui.tabs()" :aria-label="t.boardProjectFilter">
      <button
        v-for="project in tabs"
        :key="project.id"
        v-test-id="`home-board-tab-${project.id}`"
        type="button"
        role="tab"
        :class="ui.tab()"
        :aria-selected="current === project.id"
        @click="picked = project.id"
      >
        <icon-lucide-folder v-if="project.id !== ALL_PROJECTS" :class="ui.tabIcon()" />
        {{ project.name }}
      </button>
    </div>
    <AppDropdownMenuRoot v-if="rest.length" :modal="false">
      <DropdownMenuTrigger as-child>
        <AppButton size="sm" variant="ghost" :class="ui.projectsMore()">
          {{ t.more }}
          <icon-lucide-chevron-down :class="ui.moreIcon()" />
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent side="bottom" align="start" :side-offset="4" :class="menuUI.content()">
          <DropdownMenuItem
            v-for="project in rest"
            :key="project.id"
            :class="menuUI.item({ justify: 'start' })"
            @select="picked = project.id"
          >
            <icon-lucide-folder :class="ui.tabIcon()" />
            {{ project.name }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
  </nav>
</template>
