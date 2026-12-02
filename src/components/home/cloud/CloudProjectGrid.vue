<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import { useHomeStarred } from '@/app/forevector/starred'
import FileBrowserFolder from '@/components/forevector/home/FileBrowserFolder.vue'
import FileBrowserGrid from '@/components/forevector/home/FileBrowserGrid.vue'
import { fileBrowser } from '@/components/forevector/home/ui'

import type { CloudProjectCard } from './types'

/**
 * Forevector: projects as Figma's file browser shows folders: cards, or rows, under the name of the
 * team each belongs to when they come from more than one.
 */
const { groups } = defineProps<{
  groups: { id: string; heading: string | null; projects: CloudProjectCard[] }[]
}>()
const view = defineModel<'grid' | 'list'>('view', { required: true })
const emit = defineEmits<{ open: [id: string] }>()

const files = useMessages('files')
const ui = fileBrowser()
// Forevector: a project is starred on the server, as Figma stars a folder.
const stars = useHomeStarred()
const starOf = (id: string) => ({ source: 'cloud', target: { type: 'project', id } }) as const
</script>

<template>
  <div :class="ui.sections()" data-test-id="home-projects">
    <section v-for="group in groups" :key="group.id" :class="ui.section()">
      <h2 v-if="group.heading" :class="ui.sectionTitle()">{{ group.heading }}</h2>
      <FileBrowserGrid :view="view" :trailing="files.filesTab">
        <FileBrowserFolder
          v-for="project in group.projects"
          :key="project.id"
          :view="view"
          :name="project.name"
          :metadata="project.metadata"
          :previewURL="project.previewURL"
          :starred="stars.starred(starOf(project.id))"
          @open="emit('open', project.id)"
          @star="stars.toggle(starOf(project.id))"
        />
      </FileBrowserGrid>
    </section>
  </div>
</template>
