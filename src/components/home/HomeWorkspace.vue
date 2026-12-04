<script setup lang="ts">
import { uniq } from 'es-toolkit/array'
import { computed, ref, shallowRef, watch } from 'vue'

import type { DocumentKind } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'
import { useDocumentWorkspace } from '@open-pencil/vue/document/workspace'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  CLOUD_INCLUDED,
  CLOUD_STORAGE_PROVIDER_ID,
  createCloudDocument
} from '@/app/cloud/integration'
import { useHomeImport } from '@/app/forevector/home-import'
import { boardTab } from '@/app/home/board'
import { DEVICE_PROJECT, STORAGE_PROJECT } from '@/app/home/files/sources'
import { useHomeFiles, type HomeListRow } from '@/app/home/files/use'
import { useHomeLocations } from '@/app/home/locations'
import {
  activeStorageProviderID,
  readStoragePreferences,
  storagePreferencesComplete,
  storageProviderRegistry,
  type StorageDocument,
  type StorageLocation
} from '@/app/integrations/storage'
import { useCredentialSettings } from '@/app/settings/credentials/preferences/use'
import { openSettingsDialog } from '@/app/settings/dialog'
import { activeStorageLocation, createStorageWorkspaceSource } from '@/app/storage/workspace/source'
import {
  CloudTrashSection,
  CloudWorkspaceSection,
  CloudWorkspaceTree
} from '@/components/cloud/integration'
import FileBrowserHeader from '@/components/forevector/home/FileBrowserHeader.vue'
import FileBrowserLayout from '@/components/forevector/home/FileBrowserLayout.vue'
import FileBrowserProjects from '@/components/forevector/home/FileBrowserProjects.vue'
import FileBrowserResources from '@/components/forevector/home/FileBrowserResources.vue'
import FileBrowserSidebar from '@/components/forevector/home/FileBrowserSidebar.vue'
import { fileBrowser } from '@/components/forevector/home/ui'
// Forevector: Home › Reviews, in place of the Board (user, 2026-12-04: "Reviews").
import ReviewsPage from '@/components/forevector/reviews/home/ReviewsPage.vue'
// Forevector: Home's list and the agent pane, in components/forevector/work.
import HomeAgentLayout from '@/components/forevector/work/agent/HomeAgentLayout.vue'
import HomeAgentToggle from '@/components/forevector/work/agent/HomeAgentToggle.vue'
import HomeList from '@/components/forevector/work/list/HomeList.vue'
import DocumentDeleteDialog from '@/components/home/document/DocumentDeleteDialog.vue'
import HomeLocationMenu from '@/components/home/sidebar/HomeLocationMenu.vue'
import AppButton from '@/components/ui/button/AppButton.vue'

/**
 * Forevector: Home. Its sidebar of places and projects; then, by the place chosen, Home's list of
 * every file (Aura's Home, `CloudHome`), the Board (Aura's Dashboard), or a Cloud workspace's,
 * Trash's, Community's or Resources' own page under the page's header. Files dropped on it are
 * imported where New design would create.
 */
const emit = defineEmits<{ 'new-document': [kind: DocumentKind] }>()
const storage = useMessages('storage')
const files = useMessages('files')
const common = useMessages('common')
const settings = useMessages('settings')
const credentials = useMessages('credentials')
const cloudMessages = useMessages('cloud/editor')
const teamMessages = useMessages('cloud/teams')
const ui = fileBrowser()
const storageConfigured = ref(storagePreferencesComplete(activeStorageProviderID.value))
const places = useHomeLocations()

const storageWorkspace = useDocumentWorkspace<StorageDocument>({
  source: createStorageWorkspaceSource((snapshot) => {
    storageConfigured.value = snapshot.configured
  }),
  refreshInterval: 60_000,
  previewConcurrency: 6
})
// Paused credential access has its own fix, so the card offers it instead of the raw native error.
const credentialAccess = useCredentialSettings()
async function retryCredentialAccess() {
  await credentialAccess.retry()
  if (!credentialAccess.paused.value) await storageWorkspace.refresh()
}
const storageError = computed(() => {
  const error = storageWorkspace.error.value
  return error == null ? null : errorMessage(error)
})
const storageProviderLabel = computed(() => {
  const provider = storageProviderRegistry.get(activeStorageProviderID.value)
  const endpoint = readStoragePreferences(activeStorageProviderID.value).endpoint?.trim()
  if (!endpoint) return provider.label
  try {
    const hostname = new URL(endpoint).hostname
    if (hostname.endsWith('.r2.cloudflarestorage.com')) return storage.value.providerR2
    if (hostname.includes('amazonaws.com')) return storage.value.providerAmazonS3
    if (hostname.includes('backblazeb2.com')) return storage.value.providerBackblaze
    return hostname ? storage.value.providerS3 : provider.label
  } catch {
    return provider.label
  }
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
  if (kind === 'storage' && storageConfigured.value) {
    return {
      location: { providerId: activeStorageProviderID.value },
      label: sidebarStorage.value.label
    }
  }
  return null
})

/** A new document lands in the place Home shows: a Cloud workspace, the bucket, or a local file. */
function newDocument(kind: DocumentKind) {
  // Until Cloud answers, the chosen workspace is unknown, and a local file is not what was meant.
  if (places.settling.value) return
  const target = newDesignTarget.value
  // Forevector: in a Cloud project, the new document is filed there.
  if (target) void createCloudDocument(target.location, kind)
  else emit('new-document', kind)
}

/** Import, from the header or a drop, lands where New design would create. */
const importer = useHomeImport(() => newDesignTarget.value?.location ?? null)
const importable = computed(() => {
  const { kind } = places.location.value
  if (kind === 'workspace') return !places.workspace.value?.public
  return kind === 'drafts' || kind === 'storage'
})

/** Forevector: every file Home knows, for its list, the Board and the sidebar's projects. */
const homeFiles = useHomeFiles({
  serverId: places.serverId,
  workspaces: places.workspaces,
  storage: {
    documents: storageWorkspace.documents,
    lastRefreshedAt: storageWorkspace.lastRefreshedAt,
    previewURL: storageWorkspace.previewURL,
    loadPreview: storageWorkspace.loadPreview,
    label: computed(() => sidebarStorage.value.label)
  }
})

/**
 * The bucket lists in Home's list once it is set up and reachable; until then its page says how
 * to set it up, or why it cannot be read.
 */
const storageListed = computed(
  () =>
    storageConfigured.value &&
    !(storageError.value && storageWorkspace.documents.value.length === 0)
)
/**
 * Forevector: the projects Home's list opens on, by the place chosen: every project on Home, the
 * files shared with the person, this device's drafts, or the bucket; null where another page shows.
 */
const listProjects = computed<string[] | null>(() => {
  const { kind } = places.location.value
  if (kind === 'recent') return []
  if (kind === 'shared')
    return uniq(
      homeFiles.rows.value
        .filter((row) => row.source.kind === 'cloud' && row.source.file.shared)
        .map((row) => row.project.id)
    )
  if (kind === 'drafts') return [DEVICE_PROJECT]
  if (kind === 'storage' && storageListed.value) return [STORAGE_PROJECT]
  return null
})
// The Board opens on the project the list was last opened on.
watch(listProjects, (projects) => {
  const [only] = projects ?? []
  if (projects?.length === 1 && only) boardTab.value = only
})
/** Reviews and Home's list are pages of their own, which lay out their own bars. */
const onWorkPage = computed(
  () => places.location.value.kind === 'reviews' || listProjects.value !== null
)

/** What the open workspace shows, named by Cloud: a project, a team, Drafts, or the workspace. */
const workspaceHeading = ref<string>()
// Forevector: the Resources page's grid or list, kept while Home is open.
const resourcesView = ref<'grid' | 'list'>('grid')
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
 * Forevector: the Board's and the sidebar projects' New design file makes one where the person
 * stands, as Aura's Dashboard makes a workspace in the repository open (aura-shell
 * `dashboard/WorkspacesDashboard.tsx:157-163`): in the chosen project's workspace, in the bucket,
 * or among this device's drafts; with every project shown, as Home's own New design does.
 */
function newInProject(project: string) {
  if (places.settling.value) return
  const serverId = places.serverId.value
  const row = homeFiles.rows.value.find((entry) => entry.project.id === project)
  const cloud = row?.source.kind === 'cloud' && !row.source.file.shared ? row.source.file : null
  if (project === DEVICE_PROJECT) emit('new-document', 'design')
  else if (project === STORAGE_PROJECT)
    void createCloudDocument({ providerId: activeStorageProviderID.value }, 'design')
  else if (serverId && cloud)
    void createCloudDocument(
      {
        providerId: CLOUD_STORAGE_PROVIDER_ID,
        profileId: serverId,
        containerId: cloud.workspaceId
      },
      'design'
    )
  else newDocument('design')
}

// Deleting a stored file asks first; the place stays set while the dialog closes.
const deleting = shallowRef<StorageDocument | null>(null)
const deletingFrom = shallowRef<StorageLocation>(activeStorageLocation())
function askDelete(row: HomeListRow) {
  const stored = homeFiles.stored(row)
  if (!stored) return
  deletingFrom.value = stored.location
  deleting.value = stored.document
}
</script>

<template>
  <!-- Forevector: laid out as Figma's file browser, its parts in components/forevector/home. -->
  <FileBrowserLayout
    data-test-id="recent-files-home"
    :bare="onWorkPage"
    @drop-files="importer.drop"
  >
    <template #sidebar>
      <FileBrowserSidebar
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
        <template #projects>
          <FileBrowserProjects
            :rows="homeFiles.rows.value"
            @open="homeFiles.open"
            @create="newInProject"
          />
        </template>
        <!-- Forevector: the workspace's team row, drafts, projects, teams, and Trash. -->
        <template #workspace="{ workspaceId, attention }">
          <CloudWorkspaceTree :workspace-id="workspaceId" :attention="attention" />
        </template>
      </FileBrowserSidebar>
    </template>
    <template v-if="!onWorkPage" #header>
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

    <!-- Nothing until Cloud says which workspace Home opens on. -->
    <template v-if="places.settling.value" />
    <!-- Forevector: Home › Reviews beside the agent pane, where the Board was. -->
    <HomeAgentLayout v-else-if="places.location.value.kind === 'reviews'" shown>
      <ReviewsPage :files="homeFiles">
        <template #toolbar-end><HomeAgentToggle /></template>
      </ReviewsPage>
    </HomeAgentLayout>
    <!-- Forevector: Home's list beside the agent pane: every file, or those of one place. -->
    <HomeAgentLayout v-else-if="listProjects !== null" shown>
      <HomeList
        :files="homeFiles"
        :projects="listProjects"
        @create="newDocument('design')"
        @delete="askDelete"
      >
        <template #toolbar-end><HomeAgentToggle /></template>
      </HomeList>
    </HomeAgentLayout>
    <CloudWorkspaceSection
      v-else-if="places.workspace.value && places.serverId.value"
      v-model:heading="workspaceHeading"
      :server-id="places.serverId.value"
      :workspace="places.workspace.value"
      query=""
    />
    <CloudTrashSection
      v-else-if="places.location.value.kind === 'trash' && places.serverId.value"
      :server-id="places.serverId.value"
      query=""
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
      v-model:view="resourcesView"
      query=""
    />
    <!-- The bucket, until it is set up or while it cannot be read. -->
    <section v-else-if="places.location.value.kind === 'storage'">
      <div v-if="!storageConfigured" :class="ui.empty()">
        <p>{{ storage.notConfigured }}</p>
        <AppButton variant="outline" class="mt-3" @click="openSettingsDialog('storage')">
          {{ settings.title }}
        </AppButton>
      </div>
      <div
        v-else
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
    </section>
    <DocumentDeleteDialog v-model:document="deleting" :location="deletingFrom" />
  </FileBrowserLayout>
</template>
