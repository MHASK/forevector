<script setup lang="ts">
import { useWindowFocus, watchImmediate } from '@vueuse/core'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import IconFrame from '~icons/lucide/frame'
import IconRotateCcw from '~icons/lucide/rotate-ccw'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { forgetCanvas, openRecentCanvas } from '@/app/forevector/canvas/recents'
import { useEditedTime } from '@/app/forevector/edited'
import {
  forgetFileHandle,
  openRecentFileHandle,
  type RecentFileHandle
} from '@/app/forevector/file-recents'
import type { RecentsItem } from '@/app/forevector/home-recents'
import { useHomeStarred } from '@/app/forevector/starred'
import { useNotificationMessages } from '@/app/i18n/notifications'
import { forgetRecentDocument, type RecentDocument } from '@/app/recent-files'
import type { RecentFilesWorkspace } from '@/app/recent-files/workspace'
import { toast } from '@/app/shell/ui'
import { allTabs } from '@/app/tabs'
import {
  discardRecoverable,
  refreshRecoverableSnapshots,
  restoreRecoverable,
  useRecoverableWorkspace
} from '@/app/tabs/recovery'
import DocumentEntry from '@/components/home/document/DocumentEntry.vue'
import type { DocumentKindFilter } from '@/components/home/document/filter'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import FileBrowserGrid from './FileBrowserGrid.vue'
import FileBrowserNoFiles from './FileBrowserNoFiles.vue'
import FileBrowserNoResults from './FileBrowserNoResults.vue'
import FileBrowserTabs from './FileBrowserTabs.vue'
import { fileBrowser } from './ui'

type RecentsTab = 'recent' | 'shared-files' | 'shared-folders'
const RECENTS_TABS: readonly RecentsTab[] = ['recent', 'shared-files', 'shared-folders']

/**
 * Forevector: Recents as Figma's file browser shows it: under Recently viewed, every file opened,
 * every canvas project, and the unsaved copies left to recover, newest first; then the files and
 * the folders people shared, each under its tab, from the `shared` slot as Cloud lists them. The
 * kind of file to show and the grid or list sit on the tab row's end. With nothing viewed yet it
 * offers a new design or an import, which the page around it runs.
 */
const {
  workspace,
  items,
  query,
  listed = false,
  shared = false,
  signedIn = false,
  plain = false
} = defineProps<{
  workspace: RecentFilesWorkspace
  items: readonly RecentsItem[]
  query: string
  /** Something was viewed, before the search and the kind filter narrowed it. */
  listed?: boolean
  /** The build has Cloud, so files and folders can be shared with the person. */
  shared?: boolean
  /** A server is signed in to list them; until then the shared tabs show they are empty. */
  signedIn?: boolean
  /** One place's files with no tabs, as this device's Drafts. */
  plain?: boolean
}>()
const emit = defineEmits<{ open: [document: RecentDocument]; newDesign: []; import: [] }>()
const view = defineModel<'grid' | 'list'>('view', { required: true })
const kind = defineModel<DocumentKindFilter>('kind', { required: true })
const tab = defineModel<RecentsTab>('tab', { required: true })

const files = useMessages('files')
const recovery = useMessages('recovery')
const cloud = useMessages('cloud/editor')
const notifications = useNotificationMessages()
const ui = fileBrowser()
const edited = useEditedTime()
const router = useRouter()
const kindOptions = computed(() => [
  { value: 'all', label: files.value.allFiles },
  { value: 'design', label: files.value.createDesign },
  { value: 'board', label: files.value.createBoard },
  { value: 'slides', label: files.value.createSlides }
])
const tabs = computed(() => [
  ...(plain ? [] : [{ id: 'recent', label: files.value.recentlyViewed }]),
  ...(shared && !plain
    ? [
        { id: 'shared-files', label: files.value.sharedFiles },
        { id: 'shared-folders', label: files.value.sharedFolders }
      ]
    : [])
])
function select(id: string) {
  const chosen = RECENTS_TABS.find((entry) => entry === id)
  if (chosen) tab.value = chosen
}
const emptyMessage = computed(() => {
  if (kind.value === 'board') return files.value.noRecentBoards
  return kind.value === 'slides' ? files.value.noRecentSlides : files.value.noRecentDesigns
})

const previewURL = workspace.previewURL
const vWorkspacePreview = workspace.previewDirective
// Unsaved copies keep a cover of their own.
const unsaved = useRecoverableWorkspace()
const unsavedPreviewURL = unsaved.previewURL
const vUnsavedPreview = unsaved.previewDirective
// A closed tab or another window that went away can leave a copy behind.
const focused = useWindowFocus()
watchImmediate([() => allTabs.value.length, focused], () => {
  void refreshRecoverableSnapshots().catch((error: unknown) => {
    console.warn('[Recovery] Failed to list snapshots:', error)
  })
})

/** Under a card's name: when it changed, or was viewed, or that its changes are unsaved. */
function metadata(item: RecentsItem): string {
  if (item.source === 'unsaved') {
    const note = item.snapshot.crashed ? recovery.value.crashNote : files.value.unsavedChanges
    return `${note} · ${edited.ago(item.at)}`
  }
  if (view.value === 'list') return edited.ago(item.at)
  return item.source === 'file' ? edited.edited(item.at) : edited.viewed(item.at)
}

/** As Figma's Recents: an item leaves the list from its own menu; an unsaved copy is restored there. */
function menu(item: RecentsItem) {
  if (item.source === 'unsaved')
    return {
      actions: files.value.documentActions({ name: item.name }),
      delete: recovery.value.discard,
      items: [{ id: 'restore', label: files.value.restoreUnsaved, icon: IconRotateCcw }]
    }
  return {
    actions: files.value.documentActions({ name: item.name }),
    delete: files.value.removeFromRecent,
    destructive: false
  }
}

/** Runs a change to an unsaved copy, saying why when it fails. */
async function attempt(change: Promise<void>, fallback: string): Promise<void> {
  try {
    await change
  } catch (error) {
    const reason = error instanceof Error ? error.message : fallback
    toast.error(notifications.value.operationFailed({ error: reason }))
  }
}

/** A file opened in the browser, asking again for access to it. */
async function openHandle(name: string, file: RecentFileHandle): Promise<void> {
  try {
    await openRecentFileHandle(file)
  } catch (error) {
    toast.error(notifications.value.openFileFailed({ name, error: errorMessage(error) }))
  }
}

// Straight from the click: a file or folder picked in the browser asks for access only then.
function open(item: RecentsItem) {
  if (item.source === 'file') emit('open', item.document)
  else if (item.source === 'canvas')
    openRecentCanvas(item.canvas, (path = '/canvas') => void router.push(path))
  else if (item.source === 'handle') void openHandle(item.name, item.file)
  else void attempt(restoreRecoverable(item.snapshot.id), recovery.value.restoreFailed)
}
/** Its star, or none for an unsaved copy. */
const stars = useHomeStarred()
function starred(item: RecentsItem): boolean | undefined {
  const subject = stars.ofRecent(item)
  return subject ? stars.starred(subject) : undefined
}
function star(item: RecentsItem) {
  const subject = stars.ofRecent(item)
  if (subject) void stars.toggle(subject)
}
function remove(item: RecentsItem) {
  if (item.source === 'file') forgetRecentDocument(item.document.id)
  else if (item.source === 'canvas') void forgetCanvas(item.canvas.id)
  else if (item.source === 'handle') void forgetFileHandle(item.file.id)
  else void attempt(discardRecoverable(item.snapshot.id), recovery.value.discardFailed)
}
</script>

<template>
  <section>
    <!-- No Get started strip: the tour and a first file are offered once, in the first run. -->
    <FileBrowserTabs v-model:view="view" :tabs="tabs" :active="tab" @select="select">
      <template #actions>
        <AppSelect
          v-if="tab === 'recent'"
          v-model="kind"
          :label="files.fileKind"
          :options="kindOptions"
          placement="below"
          :ui="{ trigger: ui.filter() }"
          data-test-id="home-files-kind"
        />
      </template>
    </FileBrowserTabs>

    <template v-if="tab !== 'recent'">
      <slot v-if="signedIn" name="shared" :tab="tab" />
      <p v-else-if="tab === 'shared-files'" :class="ui.empty()">
        {{ cloud.homeNothingShared }}
      </p>
      <p v-else :class="ui.empty()">{{ files.noSharedFolders }}</p>
    </template>

    <FileBrowserGrid
      v-else-if="items.length"
      :view="view"
      :trailing="files.columnLastViewed"
      :location="files.columnLocation"
    >
      <template v-for="item in items" :key="item.key">
        <DocumentEntry
          v-if="item.source === 'file'"
          v-workspace-preview="item.document.id"
          :view="view"
          :name="item.name"
          :kind="item.kind"
          :metadata="metadata(item)"
          :location="item.location"
          :previewURL="previewURL(item.document.id)"
          :menu="menu(item)"
          :starred="starred(item)"
          @open="open(item)"
          @star="star(item)"
          @delete="remove(item)"
        />
        <DocumentEntry
          v-else-if="item.source === 'handle'"
          :view="view"
          :name="item.name"
          :kind="item.kind"
          :metadata="metadata(item)"
          :location="item.location"
          :menu="menu(item)"
          :starred="starred(item)"
          @open="open(item)"
          @star="star(item)"
          @delete="remove(item)"
        />
        <DocumentEntry
          v-else-if="item.source === 'unsaved'"
          v-unsaved-preview="item.snapshot.id"
          :view="view"
          :name="item.name"
          :metadata="metadata(item)"
          :location="item.location"
          :previewURL="unsavedPreviewURL(item.snapshot.id)"
          :menu="menu(item)"
          data-test-id="home-recovery"
          @open="open(item)"
          @select="open(item)"
          @delete="remove(item)"
        />
        <DocumentEntry
          v-else
          :view="view"
          :name="item.name"
          kind="canvas"
          :icon="IconFrame"
          :metadata="metadata(item)"
          :location="item.location"
          :menu="menu(item)"
          :starred="starred(item)"
          data-test-id="home-recent-canvas"
          @open="open(item)"
          @star="star(item)"
          @delete="remove(item)"
        />
      </template>
    </FileBrowserGrid>

    <!-- Nothing viewed yet: the first files to make, and the ways to start them. -->
    <FileBrowserNoFiles v-else-if="!query && !listed">
      <AppButton
        variant="solid"
        color="primary"
        size="md"
        data-test-id="home-empty-new-design"
        @click="emit('newDesign')"
      >
        <template #leading><icon-lucide-plus class="size-3.5" /></template>
        {{ files.newDesign }}
      </AppButton>
      <AppButton
        variant="outline"
        size="md"
        data-test-id="home-empty-import"
        @click="emit('import')"
      >
        {{ files.importLabel }}
      </AppButton>
    </FileBrowserNoFiles>

    <!-- What was viewed is all of another kind than the filter shows. -->
    <p v-else-if="!query" :class="ui.empty()">{{ emptyMessage }}</p>

    <!-- The search matches nothing, or files of another kind only. -->
    <FileBrowserNoResults v-else :query="query" />
  </section>
</template>
