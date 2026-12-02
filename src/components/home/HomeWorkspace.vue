<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'

import type { DocumentKind } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'
import { useDocumentWorkspace } from '@open-pencil/vue/document/workspace'
import { useMessages, useLocale } from '@open-pencil/vue/i18n'

import {
  CLOUD_INCLUDED,
  CLOUD_STORAGE_PROVIDER_ID,
  createCloudDocument
} from '@/app/cloud/integration'
// Forevector: Home laid out as Figma's file browser.
import { recentCanvasList } from '@/app/forevector/canvas/recents'
import { useEditedTime } from '@/app/forevector/edited'
import { recentFileHandleList } from '@/app/forevector/file-recents'
import { useHomeImport } from '@/app/forevector/home-import'
import { mergeRecents } from '@/app/forevector/home-recents'
import { useHomeLocations } from '@/app/home/locations'
import {
  activeStorageProviderID,
  readStoragePreferences,
  storagePreferencesComplete,
  storageProviderRegistry,
  type StorageDocument,
  type StorageLocation
} from '@/app/integrations/storage'
import { recentDocumentKind, type RecentDocument } from '@/app/recent-files'
import {
  matchingRecentFiles,
  openRecentDocument,
  useRecentFilesWorkspace
} from '@/app/recent-files/workspace'
import { useCredentialSettings } from '@/app/settings/credentials/preferences/use'
import { openSettingsDialog } from '@/app/settings/dialog'
import { activeStorageLocation, createStorageWorkspaceSource } from '@/app/storage/workspace/source'
import { openStorageDocumentInNewTab } from '@/app/tabs'
import { recoverable } from '@/app/tabs/recovery'
import {
  CloudSharedSection,
  CloudTrashSection,
  CloudWorkspaceSection,
  CloudWorkspaceTree
} from '@/components/cloud/integration'
import FileBrowserGrid from '@/components/forevector/home/FileBrowserGrid.vue'
import FileBrowserHeader from '@/components/forevector/home/FileBrowserHeader.vue'
import FileBrowserLayout from '@/components/forevector/home/FileBrowserLayout.vue'
import FileBrowserRecents from '@/components/forevector/home/FileBrowserRecents.vue'
import FileBrowserResources from '@/components/forevector/home/FileBrowserResources.vue'
import FileBrowserSearch from '@/components/forevector/home/FileBrowserSearch.vue'
import FileBrowserSidebar from '@/components/forevector/home/FileBrowserSidebar.vue'
import FileBrowserTabs from '@/components/forevector/home/FileBrowserTabs.vue'
import { fileBrowser } from '@/components/forevector/home/ui'
import DocumentDeleteDialog from '@/components/home/document/DocumentDeleteDialog.vue'
import DocumentEntry from '@/components/home/document/DocumentEntry.vue'
import { ofKind, type DocumentKindFilter } from '@/components/home/document/filter'
import HomeLocationMenu from '@/components/home/sidebar/HomeLocationMenu.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

const emit = defineEmits<{ 'new-document': [kind: DocumentKind] }>()
const storage = useMessages('storage')
const files = useMessages('files')
const common = useMessages('common')
const settings = useMessages('settings')
const credentials = useMessages('credentials')
const { locale } = useLocale()
const view = useLocalStorage<'grid' | 'list'>('open-pencil:home-files-view', 'grid')
/** Which kind of file Home lists, as Figma's file filter picks; a file of unknown kind shows in all. */
const kindFilter = useLocalStorage<DocumentKindFilter>('open-pencil:home-files-kind', 'all')
const query = ref('')
const openError = ref<string | null>(null)
const storageConfigured = ref(storagePreferencesComplete(activeStorageProviderID.value))
const places = useHomeLocations()

/** A new document lands in the place Home shows: a Cloud workspace, the bucket, or a local file. */
function newDocument(kind: DocumentKind) {
  // Until Cloud answers, the chosen workspace is unknown, and a local file is not what was meant.
  if (places.settling.value) return
  const target = newDesignTarget.value
  // Forevector: in a Cloud project, the new document is filed there.
  if (target) void createCloudDocument(target.location, kind)
  else emit('new-document', kind)
}

const workspace = useRecentFilesWorkspace()

const documents = workspace.documents

const storageWorkspace = useDocumentWorkspace<StorageDocument>({
  source: createStorageWorkspaceSource((snapshot) => {
    storageConfigured.value = snapshot.configured
  }),
  refreshInterval: 60_000,
  previewConcurrency: 6
})
const storageDocuments = storageWorkspace.documents
const storageLocation = computed(() => activeStorageLocation())
const deletingStorageDocument = shallowRef<StorageDocument | null>(null)
function documentMenu(document: StorageDocument) {
  return {
    actions: files.value.documentActions({ name: document.name }),
    delete: files.value.deleteDocument
  }
}
const storageLoading = storageWorkspace.loading
// Paused credential access has its own fix, so the card offers it instead of the raw native error.
const credentialAccess = useCredentialSettings()
async function retryCredentialAccess() {
  await credentialAccess.retry()
  if (!credentialAccess.paused.value) await storageWorkspace.refresh()
}
const storageError = computed(() => {
  const error = storageWorkspace.error.value
  if (error == null) return null
  return errorMessage(error)
})
const storageProviderLabel = computed(() => {
  const provider = storageProviderRegistry.get(activeStorageProviderID.value)
  const endpoint = readStoragePreferences(activeStorageProviderID.value).endpoint?.trim()
  let label = provider.label
  if (endpoint) {
    try {
      const hostname = new URL(endpoint).hostname
      if (hostname.endsWith('.r2.cloudflarestorage.com')) label = storage.value.providerR2
      else if (hostname.includes('amazonaws.com')) label = storage.value.providerAmazonS3
      else if (hostname.includes('backblazeb2.com')) label = storage.value.providerBackblaze
      else if (hostname) label = storage.value.providerS3
    } catch {
      label = provider.label
    }
  }
  return label
})
const storageDescription = computed(() => {
  const bucket = readStoragePreferences(activeStorageProviderID.value).bucket?.trim()
  return bucket ? `${storageProviderLabel.value} · ${bucket}` : storageProviderLabel.value
})
/**
 * Forevector: the storage bucket, as the sidebar's card reads it after Figma's plan card: the
 * bucket over its provider, or what setting one up gives.
 */
const sidebarStorage = computed(() => {
  if (!storageConfigured.value)
    return { label: files.value.storageSetUp, detail: files.value.storageSetUpDetail }
  const bucket = readStoragePreferences(activeStorageProviderID.value).bucket?.trim()
  return { label: bucket || storage.value.workspace, detail: storageProviderLabel.value }
})
/** Where New design creates, named on the button; a local file when this is null. */
const newDesignTarget = computed<{ location: StorageLocation; label: string } | null>(() => {
  const workspace = places.workspace.value
  const serverId = places.serverId.value
  if (workspace && serverId && workspace.role !== 'viewer' && !workspace.public) {
    return {
      location: {
        providerId: CLOUD_STORAGE_PROVIDER_ID,
        profileId: serverId,
        containerId: workspace.id
      },
      label: workspace.name
    }
  }
  // Shared documents belong to other people's workspaces, Trash to none, and what is made in the
  // community gallery is public at once, so a new one goes to the person's own.
  const own = places.workspaces.value.find((entry) => entry.role !== 'viewer' && !entry.public)
  const kind = places.location.value.kind
  // Forevector: Community and Resources list no workspace's files, so theirs go there too.
  const elsewhere = ['shared', 'trash', 'community', 'resources'].includes(kind)
  if ((elsewhere || workspace?.public) && own && serverId) {
    return {
      location: { providerId: CLOUD_STORAGE_PROVIDER_ID, profileId: serverId, containerId: own.id },
      label: own.name
    }
  }
  if (places.location.value.kind === 'storage' && storageConfigured.value) {
    return {
      location: { providerId: activeStorageProviderID.value },
      label: sidebarStorage.value.label
    }
  }
  return null
})
const storagePreviewURL = storageWorkspace.previewURL
const vStoragePreview = storageWorkspace.previewDirective
const normalizedQuery = computed(() => query.value.trim().toLocaleLowerCase(locale.value))
const searchedRecentFiles = computed(() =>
  matchingRecentFiles(documents.value, normalizedQuery.value, locale.value)
)
const filteredRecentFiles = computed(() =>
  searchedRecentFiles.value.filter((document) =>
    ofKind(recentDocumentKind(document), kindFilter.value)
  )
)
// Only Recent files offers the kind filter, so storage lists every kind.
const filteredStorageDocuments = computed(() =>
  storageDocuments.value.filter(
    (document) =>
      !normalizedQuery.value ||
      document.name.toLocaleLowerCase(locale.value).includes(normalizedQuery.value)
  )
)
const filteredRecoverable = computed(() =>
  recoverable.value.filter((snapshot) =>
    snapshot.documentName.toLocaleLowerCase(locale.value).includes(normalizedQuery.value)
  )
)
// Storage has none to count while its first listing loads.
// Forevector: Recents says so under its tabs, which stay to switch to what was shared; unsaved
// work is listed there, with what was viewed.
const noSearchMatches = computed(() => {
  if (!normalizedQuery.value) return false
  return (
    filteredStorageDocuments.value.length === 0 &&
    !(storageLoading.value && storageDocuments.value.length === 0)
  )
})

async function openRecent(document: RecentDocument): Promise<void> {
  openError.value = null
  try {
    // Before the storage list first loads, an empty list would hide the revision to check.
    const listed = storageWorkspace.lastRefreshedAt.value ? storageDocuments.value : undefined
    await openRecentDocument(document, listed)
  } catch (error) {
    openError.value = errorMessage(error)
  }
}

async function openStorageDocument(document: StorageDocument): Promise<void> {
  openError.value = null
  try {
    await openStorageDocumentInNewTab(document)
  } catch (error) {
    openError.value = errorMessage(error)
  }
}

// Forevector: when each file changed, as Figma's cards and rows say it, and the page's name.
const edited = useEditedTime()
const ui = fileBrowser()
const cloudMessages = useMessages('cloud/editor')
const teamMessages = useMessages('cloud/teams')
const matches = (name: string) =>
  name.toLocaleLowerCase(locale.value).includes(normalizedQuery.value)
/** Where a listed file is, for the list's last column: Drafts on this device, or its place. */
function locate(document: RecentDocument): string {
  if (document.kind === 'local') return teamMessages.value.drafts
  if (document.providerId === CLOUD_STORAGE_PROVIDER_ID) {
    const workspace = places.workspaces.value.find((entry) => entry.id === document.containerId)
    return workspace?.name ?? cloudMessages.value.workspace
  }
  return sidebarStorage.value.label
}
const recentPlaces = computed(() => ({
  locate,
  device: files.value.thisDevice,
  drafts: teamMessages.value.drafts
}))
/** Files the browser opened from a handle, as the search and the kind filter narrow them. */
const recentHandles = computed(() =>
  recentFileHandleList.value.filter(
    (entry) =>
      matches(entry.name) &&
      (kindFilter.value === 'all' ||
        (entry.kind !== undefined && ofKind(entry.kind, kindFilter.value)))
  )
)
/**
 * Forevector: Recently viewed, as Figma's: every file, canvas project, and unsaved copy, newest
 * first. Canvas projects and unsaved copies are of no kind the filter picks, so show under All.
 */
const recentItems = computed(() => {
  const all = kindFilter.value === 'all'
  return mergeRecents(
    {
      files: filteredRecentFiles.value,
      handles: recentHandles.value,
      snapshots: all ? filteredRecoverable.value : [],
      canvases: all ? recentCanvasList.value.filter((entry) => matches(entry.name)) : []
    },
    recentPlaces.value
  )
})
const viewedAny = computed(
  () =>
    documents.value.length +
      recoverable.value.length +
      recentCanvasList.value.length +
      recentFileHandleList.value.length >
    0
)
/** This device's drafts: its files and the unsaved copies, as Figma lists Drafts. */
const draftItems = computed(() =>
  mergeRecents(
    {
      files: filteredRecentFiles.value.filter((document) => document.kind === 'local'),
      handles: recentHandles.value,
      snapshots: kindFilter.value === 'all' ? filteredRecoverable.value : [],
      canvases: []
    },
    recentPlaces.value
  )
)
/** Import, from the header or a drop, lands where New design would create. */
const importer = useHomeImport(() => newDesignTarget.value?.location ?? null)
const importable = computed(() => {
  const { kind } = places.location.value
  if (kind === 'workspace') return !places.workspace.value?.public
  return kind === 'drafts' || kind === 'storage'
})
/** What the open workspace shows, named by Cloud: a project, a team, Drafts, or the workspace. */
const workspaceHeading = ref<string>()
const pageTitle = computed(() => {
  const location = places.location.value
  if (location.kind === 'storage') return sidebarStorage.value.label
  if (location.kind === 'trash') return cloudMessages.value.homeTrash
  if (location.kind === 'drafts') return teamMessages.value.drafts
  if (location.kind === 'community') return files.value.community
  if (location.kind === 'resources') return files.value.resources
  if (location.kind === 'workspace' && places.workspace.value?.public) return files.value.community
  if (location.kind === 'workspace')
    return workspaceHeading.value ?? places.workspace.value?.name ?? files.value.recents
  return files.value.recents
})
/**
 * Recents' tab, as Figma's: viewed lately, or what people shared. Files shared with the account
 * were a place of their own, so a Home last left there opens on that tab.
 */
const recentTab = ref<'recent' | 'shared-files' | 'shared-folders'>('recent')
const onRecents = computed(() => ['recent', 'shared'].includes(places.location.value.kind))
watch(
  () => places.location.value.kind,
  (kind) => {
    if (kind === 'shared') recentTab.value = 'shared-files'
  },
  { immediate: true }
)
watch(recentTab, (tab) => {
  if (tab !== 'shared-files' && places.location.value.kind === 'shared')
    places.select({ kind: 'recent', id: 'recent' })
})
</script>

<template>
  <!-- Forevector: laid out as Figma's file browser, its parts in components/forevector/home. -->
  <FileBrowserLayout data-test-id="recent-files-home" @drop-files="importer.drop">
    <template #sidebar>
      <FileBrowserSidebar
        v-model:query="query"
        :cloud="CLOUD_INCLUDED"
        :active="places.active.value"
        :account="places.account.value"
        :checking="places.checking.value"
        :workspaces="places.workspaces.value"
        :storage="sidebarStorage"
        drafts
        @select="places.select"
        @connect="places.connect"
        @open-account="places.openAccount"
        @switch-server="places.connect"
        @new-workspace="places.newWorkspace"
        @sign-out="places.signOut"
        @new-draft="emit('new-document', 'design')"
      >
        <!-- Forevector: the workspace's team row, drafts, projects, teams, and Trash. -->
        <template #workspace="{ workspaceId, attention }">
          <CloudWorkspaceTree :workspace-id="workspaceId" :attention="attention" />
        </template>
      </FileBrowserSidebar>
    </template>
    <template #header>
      <FileBrowserHeader
        :heading="pageTitle"
        :destination="newDesignTarget?.label ?? null"
        :creating-disabled="places.settling.value"
        :importable="importable"
        @new-document="newDocument"
        @import="importer.pick"
      />
    </template>
    <template #locations>
      <FileBrowserSearch v-model="query" />
      <HomeLocationMenu
        :cloud="CLOUD_INCLUDED"
        :active="places.active.value"
        :account="places.account.value"
        :checking="places.checking.value"
        :workspaces="places.workspaces.value"
        :storage="sidebarStorage"
        @select="places.select"
        @connect="places.connect"
        @new-workspace="places.newWorkspace"
      />
    </template>

    <p v-if="openError" class="mb-4 text-xs text-error" role="alert">{{ openError }}</p>
    <!-- Nothing until Cloud says which workspace Home opens on. -->
    <template v-if="places.settling.value" />
    <CloudWorkspaceSection
      v-else-if="places.workspace.value && places.serverId.value"
      v-model:heading="workspaceHeading"
      :server-id="places.serverId.value"
      :workspace="places.workspace.value"
      :query="normalizedQuery"
    />
    <CloudTrashSection
      v-else-if="places.location.value.kind === 'trash' && places.serverId.value"
      :server-id="places.serverId.value"
      :query="normalizedQuery"
    />
    <!-- Forevector: Community without a gallery, and the team's Resources. -->
    <div
      v-else-if="places.location.value.kind === 'community'"
      :class="ui.panel()"
      data-test-id="home-no-community"
    >
      <p :class="ui.panelTitle()">{{ files.noCommunity }}</p>
      <p :class="ui.panelText()">{{ files.noCommunityDescription }}</p>
    </div>
    <FileBrowserResources
      v-else-if="places.location.value.kind === 'resources'"
      v-model:view="view"
      :query="normalizedQuery"
    />
    <FileBrowserRecents
      v-else-if="onRecents"
      v-model:view="view"
      v-model:kind="kindFilter"
      v-model:tab="recentTab"
      :workspace="workspace"
      :items="recentItems"
      :listed="viewedAny"
      :query="normalizedQuery"
      :shared="CLOUD_INCLUDED"
      :signed-in="Boolean(places.serverId.value)"
      @open="openRecent"
    >
      <template #shared="{ tab }">
        <CloudSharedSection
          v-if="places.serverId.value"
          :server-id="places.serverId.value"
          :query="normalizedQuery"
          :kind="tab === 'shared-folders' ? 'projects' : 'files'"
        />
      </template>
    </FileBrowserRecents>
    <FileBrowserRecents
      v-else-if="places.location.value.kind === 'drafts'"
      v-model:view="view"
      v-model:kind="kindFilter"
      tab="recent"
      plain
      :workspace="workspace"
      :items="draftItems"
      :listed="viewedAny"
      :query="normalizedQuery"
      @open="openRecent"
    />
    <template v-else>
      <p v-if="noSearchMatches" :class="ui.empty()">
        {{ files.noMatchingFiles({ query: query.trim() }) }}
      </p>

      <section v-else-if="places.location.value.kind === 'storage'">
        <FileBrowserTabs v-model:view="view" :note="storageDescription">
          <template #actions>
            <IconButton
              :label="common.refresh"
              :class="ui.tool()"
              @click="storageWorkspace.refresh"
            >
              <icon-lucide-refresh-cw class="size-4" />
            </IconButton>
            <IconButton
              :label="settings.title"
              :class="ui.tool()"
              @click="openSettingsDialog('storage')"
            >
              <icon-lucide-settings-2 class="size-4" />
            </IconButton>
          </template>
        </FileBrowserTabs>

        <FileBrowserGrid
          v-if="storageLoading && storageDocuments.length === 0"
          view="grid"
          :aria-label="storage.loadingWorkspace"
        >
          <div v-for="index in 3" :key="index" :class="ui.skeleton()" />
        </FileBrowserGrid>

        <div
          v-else-if="storageError && storageDocuments.length === 0"
          class="rounded-[0.8125rem] border border-error/40 px-4 py-6 text-center"
          role="alert"
        >
          <template v-if="credentialAccess.paused.value">
            <p class="text-xs text-error">{{ credentials.accessPaused }}</p>
            <AppButton
              variant="outline"
              class="mt-3"
              :loading="credentialAccess.busy.value"
              data-test-id="home-storage-retry-access"
              @click="retryCredentialAccess"
            >
              {{ credentials.retryAccess }}
            </AppButton>
          </template>
          <template v-else>
            <p class="text-xs text-error">{{ storageError }}</p>
            <AppButton variant="outline" class="mt-3" @click="storageWorkspace.refresh">
              {{ common.refresh }}
            </AppButton>
          </template>
        </div>

        <FileBrowserGrid v-else-if="filteredStorageDocuments.length" :view="view">
          <template v-if="view === 'grid'">
            <DocumentEntry
              v-for="document in filteredStorageDocuments"
              :key="document.id"
              v-storage-preview="document.id"
              :name="document.name"
              :kind="document.kind"
              :metadata="edited.edited(document.updatedAt)"
              :previewURL="storagePreviewURL(document.id)"
              :menu="documentMenu(document)"
              @open="openStorageDocument(document)"
              @delete="deletingStorageDocument = document"
            />
          </template>
          <template v-else>
            <DocumentEntry
              v-for="document in filteredStorageDocuments"
              :key="document.id"
              view="list"
              :name="document.name"
              :kind="document.kind"
              :metadata="edited.ago(document.updatedAt)"
              :menu="documentMenu(document)"
              @open="openStorageDocument(document)"
              @delete="deletingStorageDocument = document"
            />
          </template>
        </FileBrowserGrid>

        <div v-else-if="!storageConfigured" :class="ui.empty()">
          <p>{{ storage.notConfigured }}</p>
          <AppButton variant="outline" class="mt-3" @click="openSettingsDialog('storage')">
            {{ settings.title }}
          </AppButton>
        </div>

        <div v-else-if="!normalizedQuery" :class="ui.empty()">
          {{ storage.emptyStorageWorkspace }}
        </div>
        <DocumentDeleteDialog
          v-model:document="deletingStorageDocument"
          :location="storageLocation"
        />
      </section>
    </template>
  </FileBrowserLayout>
</template>
