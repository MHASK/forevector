<script setup lang="ts">
import { computedAsync } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import IconFrame from '~icons/lucide/frame'
import IconPenTool from '~icons/lucide/pen-tool'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { listWorkspaceLibraries, useHomeCloud } from '@/app/cloud/integration'
import { useEditedTime } from '@/app/forevector/edited'
import { OFFERED_TEMPLATES, openTemplate, type StarterTemplate } from '@/app/forevector/templates'
import { useLibraryService } from '@/app/libraries/service'
import DocumentEntry from '@/components/home/document/DocumentEntry.vue'

import FileBrowserGrid from './FileBrowserGrid.vue'
import FileBrowserTabs from './FileBrowserTabs.vue'
import { fileBrowser } from './ui'

/**
 * Forevector: Resources, laid out as Figma's: tabs for the team's component libraries and its
 * templates, each listing only what there is. Libraries are those published in the team server's
 * workspaces, or, signed out, this browser's. Templates are the tour, and the sample canvas
 * while canvases are offered.
 */
const { query } = defineProps<{ query: string }>()
const view = defineModel<'grid' | 'list'>('view', { required: true })

type ResourcesTab = 'libraries' | 'templates'
const tab = ref<ResourcesTab>('libraries')
const files = useMessages('files')
const ui = fileBrowser()
const edited = useEditedTime()
const router = useRouter()
const service = useLibraryService()

const tabs = computed(() => [
  { id: 'libraries', label: files.value.resourcesLibraries },
  { id: 'templates', label: files.value.resourcesTemplates }
])
function select(id: string) {
  if (id === 'libraries' || id === 'templates') tab.value = id
}

// Signed in to a team server, the libraries published in its workspaces, newest first; signed
// out, whatever the library service reads.
const cloud = useHomeCloud()
const isLoading = ref(false)
const libraries = computedAsync(
  async () => {
    const serverId = cloud.serverId.value
    const workspaces = cloud.workspaces.value.filter((workspace) => !workspace.public)
    if (!serverId || workspaces.length === 0) return service.listLibraries()
    const listed = await Promise.all(
      workspaces.map((workspace) => listWorkspaceLibraries(serverId, workspace.id))
    )
    return listed.flat().toSorted((a, b) => b.publishedAt.localeCompare(a.publishedAt))
  },
  [],
  {
    evaluating: isLoading,
    onError: (error) => console.warn('[Resources] Could not list libraries:', error)
  }
)
const matches = (name: string) => !query || name.toLocaleLowerCase().includes(query)
const shownLibraries = computed(() => libraries.value.filter((library) => matches(library.name)))

const templates = computed(() =>
  (
    [
      {
        id: 'tour',
        icon: IconPenTool,
        name: files.value.getStartedTour,
        detail: files.value.getStartedTourDetail
      },
      {
        id: 'sample',
        icon: IconFrame,
        name: files.value.getStartedSample,
        detail: files.value.getStartedSampleDetail
      }
    ] as const satisfies readonly { id: StarterTemplate; [key: string]: unknown }[]
  ).filter((template) => OFFERED_TEMPLATES.includes(template.id) && matches(template.name))
)
</script>

<template>
  <section>
    <FileBrowserTabs v-model:view="view" :tabs="tabs" :active="tab" @select="select" />

    <template v-if="tab === 'libraries'">
      <FileBrowserGrid v-if="isLoading && !libraries.length" view="grid">
        <div v-for="index in 2" :key="index" :class="ui.skeleton()" />
      </FileBrowserGrid>
      <ul v-else-if="shownLibraries.length" :class="ui.resourceList()">
        <li
          v-for="library in shownLibraries"
          :key="library.libraryId"
          :class="ui.resourceRow()"
          data-test-id="home-library"
        >
          <icon-lucide-library :class="ui.resourceIcon()" aria-hidden="true" />
          <span :class="ui.resourceName()">{{ library.name }}</span>
          <span :class="ui.resourceDetail()">
            {{ files.libraryComponents(library.assetCount) }}
          </span>
          <span :class="ui.resourceDetail()">{{ edited.ago(library.publishedAt) }}</span>
        </li>
      </ul>
      <div v-else :class="ui.panel()" data-test-id="home-no-libraries">
        <p :class="ui.panelTitle()">{{ files.noLibraries }}</p>
        <p :class="ui.panelText()">{{ files.noLibrariesDescription }}</p>
      </div>
    </template>

    <FileBrowserGrid v-else-if="templates.length" :view="view">
      <DocumentEntry
        v-for="template in templates"
        :key="template.id"
        :owner="null"
        :view="view"
        :name="template.name"
        :icon="template.icon"
        :metadata="template.detail"
        v-test-id="`home-template-${template.id}`"
        @open="openTemplate(template.id, template.name, router)"
      />
    </FileBrowserGrid>
    <p v-else :class="ui.empty()">{{ files.noMatchingFiles({ query }) }}</p>
  </section>
</template>
