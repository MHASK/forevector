<script setup lang="ts">
import { computed, type Component } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditedTime } from '@/app/forevector/edited'
import { useHomeStarred } from '@/app/forevector/starred'
import FileBrowserGrid from '@/components/forevector/home/FileBrowserGrid.vue'
import { fileBrowser } from '@/components/forevector/home/ui'
import DocumentEntry from '@/components/home/document/DocumentEntry.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

import CloudSyncIcon from './CloudSyncIcon.vue'
import type { CloudDocumentRow } from './types'

/**
 * One Cloud workspace on the home tab: its files with where each stands against the server, and
 * what needs attention.
 *
 * Forevector: the file browser's header names the page and its tabs row holds the grid or list,
 * the members, and how much storage is used, so this lists the files alone.
 */
const {
  heading,
  role = null,
  documents,
  state = 'ready',
  canCreate = false,
  canDelete = false,
  actions = []
} = defineProps<{
  heading: string
  /** The person's role in the workspace, when it is a workspace rather than a shared list. */
  role?: string | null
  documents: CloudDocumentRow[]
  state?: 'loading' | 'ready' | 'offline' | 'error'
  /** The person may create designs here. */
  canCreate?: boolean
  /** The person may delete the designs listed here. */
  canDelete?: boolean
  /** Forevector: more items for a document's menu, such as Move to project, where `shown`. */
  actions?: {
    id: string
    label: string
    icon?: Component
    shown?: (document: CloudDocumentRow) => boolean
  }[]
}>()

const view = defineModel<'grid' | 'list'>('view', { default: 'grid' })
const emit = defineEmits<{
  open: [document: CloudDocumentRow]
  delete: [document: CloudDocumentRow]
  newDesign: []
  refresh: []
  reviewConflicts: []
  action: [id: string, document: CloudDocumentRow]
}>()
// Forevector: a file is starred on the server, from its card's star or its menu.
const stars = useHomeStarred()
const starOf = (id: string) => ({ source: 'cloud', target: { type: 'document', id } }) as const

const t = useMessages('cloud/editor')
// Forevector: files in the file browser's grid.
const fileBrowserUI = fileBrowser()
const files = useMessages('files')
const menu = (document: CloudDocumentRow) =>
  canDelete
    ? {
        actions: files.value.documentActions({ name: document.name }),
        delete: files.value.deleteDocument,
        items: actions.filter((action) => action.shown?.(document) ?? true)
      }
    : undefined
const conflicts = computed(() => documents.filter((document) => document.sync === 'conflict'))
// Forevector: when each changed, as Figma's cards ("Edited … ago") and rows ("… ago") say it.
const edited = useEditedTime()
function editedAt(document: CloudDocumentRow) {
  if (!document.updatedAt) return document.editedAt
  return view.value === 'grid' ? edited.edited(document.updatedAt) : edited.ago(document.updatedAt)
}
const metadata = (document: CloudDocumentRow) =>
  document.editedBy ? `${editedAt(document)} · ${document.editedBy}` : editedAt(document)
</script>

<template>
  <section class="flex min-w-0 flex-col gap-4">
    <AppAlert
      v-if="state === 'offline'"
      tone="info"
      :heading="t.homeOfflineHeading"
      :description="t.homeOfflineDescription"
    />
    <AppAlert
      v-else-if="state === 'error'"
      tone="error"
      :heading="t.homeLoadFailedHeading"
      :description="t.homeLoadFailedDescription"
    >
      <template #actions>
        <AppButton size="sm" variant="outline" @click="emit('refresh')">{{ t.tryAgain }}</AppButton>
      </template>
    </AppAlert>
    <AppAlert
      v-if="conflicts.length"
      tone="warning"
      :heading="
        conflicts.length === 1
          ? t.changedInTwoPlaces({ name: conflicts[0]?.name ?? '' })
          : t.homeConflicts(conflicts.length)
      "
      :description="t.conflictDescription"
    >
      <template #actions>
        <AppButton size="sm" variant="outline" @click="emit('reviewConflicts')">{{
          t.homeReview
        }}</AppButton>
      </template>
    </AppAlert>

    <FileBrowserGrid v-if="state === 'loading'" view="grid" :aria-label="t.homeLoadingFiles">
      <div v-for="index in 4" :key="index" :class="fileBrowserUI.skeleton()" />
    </FileBrowserGrid>

    <div v-else-if="documents.length === 0" :class="fileBrowserUI.empty()">
      <h2 class="font-[550] text-surface">
        {{ role ? t.homeEmptyWorkspace({ workspace: heading }) : t.homeNothingShared }}
      </h2>
      <p class="mt-1">
        {{ role ? t.homeEmptyWorkspaceDescription : t.homeNothingSharedDescription }}
      </p>
      <AppButton
        v-if="canCreate"
        color="primary"
        variant="solid"
        class="mt-3"
        @click="emit('newDesign')"
      >
        <template #leading><icon-lucide-plus class="size-3.5" /></template>
        {{ t.homeNewDesign }}
      </AppButton>
    </div>

    <FileBrowserGrid v-else :view="view">
      <DocumentEntry
        v-for="document in documents"
        :key="document.id"
        :view="view"
        :name="document.name"
        :kind="document.kind"
        :metadata="metadata(document)"
        :previewURL="document.previewURL"
        :menu="menu(document)"
        :starred="stars.starred(starOf(document.id))"
        @star="stars.toggle(starOf(document.id))"
        @open="emit('open', document)"
        @delete="emit('delete', document)"
        @select="(id) => emit('action', id, document)"
      >
        <template #status>
          <Tip v-if="document.permission === 'view'" :label="t.homeViewOnlyTip">
            <icon-lucide-eye class="size-3" role="img" :aria-label="t.viewOnly" />
          </Tip>
          <Tip
            v-if="document.libraryName"
            :label="t.homeLibraryTip({ name: document.libraryName })"
          >
            <icon-lucide-library
              class="size-3 text-component"
              role="img"
              :aria-label="t.homeLibraryTip({ name: document.libraryName })"
            />
          </Tip>
          <Tip v-if="document.shared" :label="t.homeSharedTip">
            <icon-lucide-users class="size-3" role="img" :aria-label="t.homeShared" />
          </Tip>
          <CloudSyncIcon :state="document.sync" />
        </template>
      </DocumentEntry>
    </FileBrowserGrid>
  </section>
</template>
