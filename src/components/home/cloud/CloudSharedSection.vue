<script setup lang="ts">
import { useAsyncState, useLocalStorage } from '@vueuse/core'
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'

import type { SharedDocument } from '@open-pencil/cloud/contract'
import { useMessages, useLocale } from '@open-pencil/vue/i18n'

// Forevector: a shared canvas project opens in the canvas.
import { cloudCanvasPath } from '@/app/cloud/canvas/link'
import { findCloudServer } from '@/app/cloud/servers/store'
import { cloudAPIClient, cloudConnection } from '@/app/cloud/sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'
// Forevector: projects shared with the account, as Figma's Recents lists shared folders.
import { loadWorkspaceBrowser, selectHomeScope, workspaceBrowser } from '@/app/cloud/teams/browser'
import { useDateFormat } from '@/app/i18n/date'
import { openStorageDocumentInNewTab } from '@/app/tabs'
import { fileBrowser } from '@/components/forevector/home/ui'

import CloudProjectGrid from './CloudProjectGrid.vue'
import CloudWorkspaceView from './CloudWorkspaceView.vue'
import type { CloudDocumentRow } from './types'

/**
 * Documents people on the server Home shows shared with this account directly.
 *
 * Forevector: or, as `kind` says, the projects people gave the account a role in, in teams it is
 * not in: Recents' Shared files and Shared projects tabs.
 */
const {
  serverId,
  query = '',
  kind = 'files'
} = defineProps<{
  serverId: string
  /** Home's search, already lowercased in the app's locale. */
  query?: string
  kind?: 'files' | 'projects'
}>()

const { locale } = useLocale()
const t = useMessages('cloud/editor')
const dates = useDateFormat()
const view = useLocalStorage<'grid' | 'list'>('open-pencil:home-files-view', 'grid')
const {
  state: documents,
  isLoading,
  error,
  execute: refresh
} = useAsyncState(
  async (): Promise<SharedDocument[]> => {
    const server = findCloudServer(serverId)
    const discovery = cloudConnection(serverId).discovery
    if (!server || !discovery) return []
    return cloudAPIClient(server, discovery).listSharedDocuments()
  },
  [],
  // Keep the last list on screen while it reloads.
  { resetOnExecute: false }
)
// Home's server can change under this list; another server's documents never stay listed.
watch(
  () => serverId,
  () => {
    documents.value = []
    void refresh()
  }
)
const state = computed(() => {
  if (isLoading.value) return 'loading'
  return error.value ? 'error' : 'ready'
})

const rows = computed<CloudDocumentRow[]>(() =>
  documents.value.map((document) => ({
    id: document.id,
    name: document.name,
    kind: document.kind,
    editedAt: dates.relative(document.updatedAt),
    updatedAt: document.updatedAt,
    editedBy: document.sharedBy
      ? t.value.homeSharedBy({ name: document.sharedBy.name })
      : undefined,
    sync: 'synced',
    permission: document.permission
  }))
)

const matching = computed(() =>
  query
    ? rows.value.filter((row) => row.name.toLocaleLowerCase(locale.value).includes(query))
    : rows.value
)

const router = useRouter()

function open(row: CloudDocumentRow) {
  const document = documents.value.find((candidate) => candidate.id === row.id)
  if (!document) return
  const server = findCloudServer(serverId)
  if (document.kind === 'canvas' && server) {
    void router.push(cloudCanvasPath({ server: server.url, documentId: document.id }))
    return
  }
  // A shared document stays in its owner's workspace; the direct grant is what opens it. Opening
  // reports its own failure.
  void openStorageDocumentInNewTab(
    {
      id: document.id,
      name: document.name,
      updatedAt: document.updatedAt,
      revision: document.currentRevisionId
    },
    {
      providerId: CLOUD_STORAGE_PROVIDER_ID,
      profileId: serverId,
      containerId: document.workspaceId
    }
  ).catch(() => undefined)
}

const files = useMessages('files')
const ui = fileBrowser()
const workspaces = computed(() => cloudConnection(serverId).workspaces)
watch(
  () => (kind === 'projects' ? workspaces.value.map((workspace) => workspace.id) : []),
  (ids) => {
    for (const id of ids) void loadWorkspaceBrowser(serverId, id)
  },
  { immediate: true }
)
/** Each workspace's projects in teams the account is not in that still give it a role. */
const sharedProjects = computed(() =>
  workspaces.value
    .map((workspace) => {
      const browser = workspaceBrowser(serverId, workspace.id)
      const outside = new Set(
        (browser?.teams ?? []).filter((team) => team.role === null).map((team) => team.id)
      )
      return {
        id: workspace.id,
        heading: workspaces.value.length > 1 ? workspace.name : null,
        projects: (browser?.projects ?? [])
          .filter(
            (project) =>
              project.role !== null &&
              outside.has(project.teamId) &&
              (!query || project.name.toLocaleLowerCase(locale.value).includes(query))
          )
          .map((project) => ({
            id: project.id,
            name: project.name,
            metadata: browser?.teams.find((team) => team.id === project.teamId)?.name ?? ''
          }))
      }
    })
    .filter((group) => group.projects.length > 0)
)
function openProject(id: string) {
  const group = sharedProjects.value.find((entry) =>
    entry.projects.some((project) => project.id === id)
  )
  if (group) selectHomeScope(group.id, { kind: 'project', id })
}
</script>

<template>
  <template v-if="kind === 'projects'">
    <CloudProjectGrid
      v-if="sharedProjects.length"
      v-model:view="view"
      :groups="sharedProjects"
      @open="openProject"
    />
    <div v-else :class="ui.empty()">
      <p class="font-[550] text-surface">{{ files.noSharedFolders }}</p>
      <p class="mt-1">{{ files.noSharedFoldersDescription }}</p>
    </div>
  </template>
  <CloudWorkspaceView
    v-else
    v-model:view="view"
    :heading="t.homeSharedWithYou"
    :documents="matching"
    :query="query"
    :state="state"
    @open="open"
    @refresh="refresh"
  />
</template>
