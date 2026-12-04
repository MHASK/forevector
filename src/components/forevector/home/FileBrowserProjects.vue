<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { projectsOf, toggled } from '@/app/home/files/model'
import type { HomeListRow } from '@/app/home/files/use'
import IconButton from '@/components/ui/button/IconButton.vue'

import { fileBrowser } from './ui'

/**
 * Forevector: the projects in the sidebar, Aura's workspace list (aura-shell
 * `components/WorkspaceRoster.tsx`, `components/nav/roster/RosterGroupHeader.tsx:103-116`,
 * `RepositoryGroup.tsx:69-136`): a heading that folds every project, then each project with its
 * mark, its name, its count while folded and a + on hover that starts a file in it, and under an
 * open project its files, newest first, five until "Show N more". Folded projects are remembered.
 */
const { rows } = defineProps<{ rows: readonly HomeListRow[] }>()
const emit = defineEmits<{ open: [row: HomeListRow]; create: [project: string] }>()

const t = useMessages('work/home')
const ui = fileBrowser()

/** Rows a project shows before "Show N more" (RepositoryGroup.tsx:122-131). */
const SHOWN = 5

const open = computed(() => rows.filter((row) => !row.archived))
const projects = computed(() =>
  projectsOf(open.value).map((project) => ({
    ...project,
    rows: open.value
      .filter((row) => row.project.id === project.id)
      .toSorted((a, b) => b.activeAt - a.activeAt)
  }))
)
const folded = useLocalStorage<string[]>('forevector:home-projects-folded', [])
const expanded = ref<string[]>([])
const anyOpen = computed(() => projects.value.some((project) => !folded.value.includes(project.id)))

function foldAll() {
  folded.value = anyOpen.value ? projects.value.map((project) => project.id) : []
}
</script>

<template>
  <section v-if="projects.length" :class="ui.projects()" data-test-id="home-projects">
    <button
      type="button"
      :class="ui.starredHead()"
      :aria-expanded="anyOpen"
      data-test-id="home-projects-toggle"
      @click="foldAll"
    >
      <span :class="ui.label()">{{ t.projects }}</span>
      <icon-lucide-chevron-down
        :class="ui.projectsCaret()"
        :data-open="anyOpen"
        aria-hidden="true"
      />
    </button>
    <section v-for="project in projects" :key="project.id" :class="ui.project()">
      <header :class="ui.projectHead()">
        <button
          v-test-id="`home-project-${project.id}`"
          type="button"
          :class="ui.projectTitle()"
          :aria-expanded="!folded.includes(project.id)"
          @click="folded = toggled(folded, project.id)"
        >
          <span :class="ui.projectMark()">
            <icon-lucide-folder :class="ui.projectIcon()" />
            <icon-lucide-chevron-right
              data-direction="reading"
              v-if="folded.includes(project.id)"
              :class="ui.projectChevron()"
              aria-hidden="true"
            />
            <icon-lucide-chevron-down v-else :class="ui.projectChevron()" aria-hidden="true" />
          </span>
          <span :class="ui.projectName()">{{ project.name }}</span>
          <small v-if="folded.includes(project.id)" :class="ui.projectCount()">{{
            project.rows.length
          }}</small>
        </button>
        <IconButton
          :label="t.newFileIn({ project: project.name })"
          :class="ui.projectAdd()"
          @click="emit('create', project.id)"
        >
          <icon-lucide-plus class="size-4" />
        </IconButton>
      </header>
      <template v-if="!folded.includes(project.id)">
        <button
          v-for="row in expanded.includes(project.id) ? project.rows : project.rows.slice(0, SHOWN)"
          :key="row.id"
          type="button"
          :class="ui.projectItem()"
          @click="emit('open', row)"
        >
          <icon-lucide-file :class="ui.projectItemIcon()" />
          <span :class="ui.label()">{{ row.name }}</span>
        </button>
        <button
          v-if="project.rows.length > SHOWN"
          type="button"
          :class="ui.projectMore()"
          @click="expanded = toggled(expanded, project.id)"
        >
          <icon-lucide-chevron-down
            v-if="expanded.includes(project.id)"
            :class="ui.projectItemIcon()"
          />
          <icon-lucide-chevron-right
            v-else
            data-direction="reading"
            :class="ui.projectItemIcon()"
          />
          <span :class="ui.label()">{{
            expanded.includes(project.id) ? t.showFewer : t.showMore(project.rows.length - SHOWN)
          }}</span>
        </button>
      </template>
    </section>
  </section>
</template>
