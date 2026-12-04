<script setup lang="ts">
import { computedAsync, useLocalStorage, useOnline } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import IconFolderInput from '~icons/lucide/folder-input'
import IconLibrary from '~icons/lucide/library'

import { type DocumentSummary, type ProjectSummary } from '@open-pencil/cloud/contract'
import { errorMessage } from '@open-pencil/std/errors'
import { useDocumentWorkspace } from '@open-pencil/vue/document/workspace'
import { useMessages, useLocale } from '@open-pencil/vue/i18n'

// Forevector: canvas projects, listed beside the workspace's files.
import { listCloudCanvases, trashCloudCanvas } from '@/app/cloud/canvas/documents'
import { cloudCanvasPath } from '@/app/cloud/canvas/link'
import { cloudSyncState } from '@/app/cloud/documents/status'
import { refreshHomeCloud } from '@/app/cloud/home'
import { listHomeCloudMembers, type HomeCloudMember } from '@/app/cloud/home-files'
import { findCloudServer } from '@/app/cloud/servers/store'
import { cloudAPIClient, cloudConnection } from '@/app/cloud/sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'
// Forevector: what Home shows of the workspace, and filing its files under projects.
import {
  homeScope,
  inHomeScope,
  loadWorkspaceBrowser,
  scopeTarget,
  selectHomeScope,
  teamsRevision,
  workspaceBrowser
} from '@/app/cloud/teams/browser'
import { openRoles } from '@/app/cloud/teams/members'
import {
  createInHomeScope,
  joinTeam,
  openMoveDialog,
  openNameDialog,
  setLibraryReach
} from '@/app/cloud/teams/structure'
import { openWorkspaceMembers } from '@/app/cloud/workspaces/manage'
// Forevector: a project's activity, on its page.
import type { ActivityTarget } from '@/app/forevector/activity/entries'
import { openActivityTarget } from '@/app/forevector/activity/files'
import {
  cloudFileArchive,
  cloudFileLink,
  copyName,
  duplicateCloudCanvas,
  duplicateStoredDocument,
  renameCloudCanvas,
  renameStoredDocument
} from '@/app/forevector/home/card-actions'
import { useWorkStore } from '@/app/forevector/work/use'
import { useDateFormat } from '@/app/i18n/date'
import { useNotificationMessages } from '@/app/i18n/notifications'
import {
  sameStorageLocation,
  storageLocationOf,
  type StorageDocument,
  type StorageLocation
} from '@/app/integrations/storage'
import { toast } from '@/app/shell/ui'
import { formatStorageBytes } from '@/app/storage/format-bytes'
import { getLocalCanvasStore, type LocalCanvasMeta } from '@/app/storage/local-store'
import { pendingSyncCount, syncUIState, uploadProgressByCanvas } from '@/app/storage/sync'
import { createStorageWorkspaceSource } from '@/app/storage/workspace/source'
import { openStorageDocumentInNewTab } from '@/app/tabs'
import ProjectActivity from '@/components/forevector/activity/ProjectActivity.vue'
import FileBrowserTabs from '@/components/forevector/home/FileBrowserTabs.vue'
import { fileBrowser } from '@/components/forevector/home/ui'
import DocumentDeleteDialog from '@/components/home/document/DocumentDeleteDialog.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import { AppConfirmationDialog } from '@/components/ui/dialog'

import CloudProjectGrid from './CloudProjectGrid.vue'
import CloudTeamMembers from './CloudTeamMembers.vue'
import CloudWorkspaceView from './CloudWorkspaceView.vue'
import type { CloudDocumentRow, CloudProjectCard } from './types'

/** One workspace of the server Home shows, listed with this device's copies and their state. */
const {
  serverId,
  workspace,
  query = ''
} = defineProps<{
  serverId: string
  workspace: { id: string; name: string; role: 'viewer' | 'editor' | 'admin' }
  /** Home's search, already lowercased in the app's locale. */
  query?: string
}>()

const { locale } = useLocale()
const t = useMessages('cloud/editor')
const teams = useMessages('cloud/teams')
const common = useMessages('common')
const fileMessages = useMessages('files')
const activityCopy = useMessages('work/activity')
const ui = fileBrowser()
const dates = useDateFormat()
const online = useOnline()
const view = useLocalStorage<'grid' | 'list'>('open-pencil:home-files-view', 'grid')
const location = computed<StorageLocation>(() => ({
  providerId: CLOUD_STORAGE_PROVIDER_ID,
  profileId: serverId,
  containerId: workspace.id
}))

// What this device holds, shown when the server cannot list the workspace.
const fallback = shallowRef<StorageDocument[]>([])
const files = useDocumentWorkspace<StorageDocument>({
  source: createStorageWorkspaceSource(
    (snapshot) => {
      fallback.value = snapshot.documents
    },
    () => location.value
  ),
  refreshInterval: 60_000,
  previewConcurrency: 6
})
// Both reads re-run when the workspace or its files change; a slower earlier read never
// overwrites a newer one.
const metas = computedAsync<ReadonlyMap<string, LocalCanvasMeta>>(async () => {
  const requested = location.value
  // Read before the await, so the sync engine's progress re-runs this too.
  void [files.documents.value, syncUIState.value, pendingSyncCount.value]
  const all = await getLocalCanvasStore().listMetas(true)
  const here = all.filter((meta) => sameStorageLocation(storageLocationOf(meta), requested))
  return new Map(here.map((meta) => [meta.id, meta]))
}, new Map())

const usage = computedAsync<{ usedBytes: number; totalBytes: number | null } | null>(async () => {
  void files.documents.value
  const workspaceId = workspace.id
  const server = findCloudServer(serverId)
  const discovery = cloudConnection(serverId).discovery
  if (!server || !discovery) return null
  try {
    const { limits, usage: used } = await cloudAPIClient(
      server,
      discovery
    ).getWorkspaceEntitlements(workspaceId)
    return { usedBytes: used.committedStorageBytes, totalBytes: limits.maximumStorageBytes }
  } catch {
    // Usage is a detail; the files still list without it.
    return null
  }
}, null)

// Forevector: the workspace's canvas projects, read with its files; they open in the canvas.
const router = useRouter()
/** Bumped when a canvas goes to Trash here, so the list reads again. */
const canvasesRevision = ref(0)
const canvases = computedAsync<DocumentSummary[]>(async () => {
  void [files.documents.value, teamsRevision.value, canvasesRevision.value]
  return listCloudCanvases(serverId, workspace.id).catch(() => [])
}, [])

watch(location, () => {
  fallback.value = []
  void files.refresh()
})
// Forevector: a file moved, or a team or project changed, lists the workspace again.
watch(teamsRevision, () => void files.refresh())
const browser = computed(() => workspaceBrowser(serverId, workspace.id))
const scope = computed(() => homeScope(workspace.id, browser.value))
const scoped = computed(() => {
  const { team, project } = scopeTarget(scope.value, browser.value)
  if (project) return { heading: project.name, subtitle: team?.name }
  if (team) return { heading: team.name, subtitle: workspace.name }
  if (scope.value.kind === 'drafts')
    return { heading: teams.value.drafts, subtitle: workspace.name }
  // Forevector: every file of the workspace is All projects, as Figma's sidebar names it.
  return { heading: fileMessages.value.allFolders, subtitle: workspace.name }
})
const place = computed(() => ({ serverId, workspaceId: workspace.id }))

// Forevector: the page as Figma's file browser shows it. The header names it; under it, a team's
// projects, files, and members are tabs, and so are a workspace's files and all its projects.
/** The page's name for the file browser's header: the project, the team, or Drafts. */
const heading = defineModel<string>('heading')
watch(
  () => scoped.value.heading,
  (value) => {
    heading.value = value
  },
  { immediate: true }
)
const target = computed(() => scopeTarget(scope.value, browser.value))
const team = computed(() => (scope.value.kind === 'team' ? target.value.team : null))
const project = computed(() => target.value.project)
const scopeKey = computed(() => {
  const current = scope.value
  return current.kind === 'team' || current.kind === 'project'
    ? `${current.kind}:${current.id}`
    : current.kind
})
const tabs = computed(() => {
  const filesTab = { id: 'files', label: fileMessages.value.filesTab }
  const projectsTab = { id: 'projects', label: fileMessages.value.projectsTab }
  if (scope.value.kind === 'team')
    return [projectsTab, filesTab, { id: 'members', label: teams.value.members }]
  if (scope.value.kind === 'all') return [projectsTab, filesTab]
  return []
})
const chosenTab = ref<string | null>(null)
watch(scopeKey, () => {
  chosenTab.value = null
})
const tab = computed(
  () => tabs.value.find((entry) => entry.id === chosenTab.value)?.id ?? tabs.value[0]?.id ?? 'files'
)
const note = computed(() => (tabs.value.length ? null : (scoped.value.subtitle ?? null)))
// Forevector: a project's activity, shown in place of its files while the person asks for it.
const activityShown = ref(false)
watch(scopeKey, () => {
  activityShown.value = false
})
const usageLabel = computed(() => {
  const current = usage.value
  if (!current) return null
  const used = formatStorageBytes(current.usedBytes)
  return current.totalBytes === null
    ? t.value.homeUsageUsed({ used })
    : t.value.homeUsageOf({ used, total: formatStorageBytes(current.totalBytes) })
})

/** A project's card: how many files it holds, over the newest one's preview. */
function projectCard(entry: ProjectSummary): CloudProjectCard {
  const inside = files.documents.value.filter((document) => document.projectId === entry.id)
  // Forevector: its canvas projects count too.
  const canvasCount = canvases.value.filter((canvas) => canvas.projectId === entry.id).length
  const newest = inside.reduce<StorageDocument | null>(
    (latest, document) => (!latest || document.updatedAt > latest.updatedAt ? document : latest),
    null
  )
  return {
    id: entry.id,
    name: entry.name,
    metadata: fileMessages.value.projectFiles(inside.length + canvasCount),
    previewURL: newest ? files.previewURL(newest.id) : null
  }
}
/** The team's projects, or every team's under its name, as Home's search narrows them. */
const projectGroups = computed(() => {
  const current = browser.value
  if (!current) return []
  const shownTeam = team.value
  const groups = shownTeam ? [shownTeam] : current.teams
  return groups
    .map((entry) => ({
      id: entry.id,
      heading: shownTeam ? null : entry.name,
      projects: current.projects
        .filter(
          (candidate) =>
            candidate.teamId === entry.id &&
            (!query || candidate.name.toLocaleLowerCase(locale.value).includes(query))
        )
        .map(projectCard)
    }))
    .filter((group) => group.projects.length > 0)
})
function openProject(id: string) {
  selectHomeScope(workspace.id, { kind: 'project', id })
}
const actions = computed(() => [
  {
    id: 'move',
    label: teams.value.moveToProject,
    icon: IconFolderInput,
    shown: (row: CloudDocumentRow) => row.permission === 'edit'
  },
  {
    id: 'library-workspace',
    label: teams.value.libraryShareWorkspace,
    icon: IconLibrary,
    shown: (row: CloudDocumentRow) =>
      Boolean(row.libraryName && row.projectId && !row.libraryWorkspaceWide)
  },
  {
    id: 'library-team',
    label: teams.value.libraryShareTeam,
    icon: IconLibrary,
    shown: (row: CloudDocumentRow) =>
      Boolean(row.libraryName && row.projectId && row.libraryWorkspaceWide)
  }
])
const members = shallowRef<HomeCloudMember[]>([])
async function loadMembers(id: string) {
  members.value = await listHomeCloudMembers(id).catch(() => [])
}
watch(
  () => serverId,
  (id) => void loadMembers(id),
  { immediate: true }
)
function ownerOf(userId: string | undefined) {
  return members.value.find((member) => member.id === userId) ?? null
}
function copyLink(row: CloudDocumentRow) {
  const url = cloudFileLink(serverId, row.id, row.kind === 'canvas')
  if (url) void navigator.clipboard.writeText(url)
}
// Forevector: the card menu's Rename, Duplicate, Archive and Open in new tab (card-actions.ts).
const work = useWorkStore()
const notifications = useNotificationMessages()
async function attempt(change: () => Promise<void>) {
  try {
    await change()
  } catch (error) {
    toast.error(notifications.value.operationFailed({ error: errorMessage(error) }))
  }
}
function storedOf(row: CloudDocumentRow) {
  return listed.value.find((candidate) => candidate.id === row.id) ?? null
}
function rename(row: CloudDocumentRow, name: string) {
  void attempt(async () => {
    if (row.kind === 'canvas') {
      await renameCloudCanvas(serverId, row.id, name)
      canvasesRevision.value++
      return
    }
    const document = storedOf(row)
    if (document) await renameStoredDocument(document, location.value, name)
  })
}
function duplicate(row: CloudDocumentRow) {
  const name = copyName(
    row.name,
    fileMessages.value.cardCopyName,
    rows.value.map((each) => each.name)
  )
  void attempt(async () => {
    if (row.kind === 'canvas') {
      await duplicateCloudCanvas(serverId, row.id, name)
      canvasesRevision.value++
      return
    }
    const document = storedOf(row)
    if (document) await duplicateStoredDocument(document, location.value, name)
    await files.refresh()
  })
}
function setArchived(row: CloudDocumentRow) {
  const { ref: file } = cloudFileArchive(work.snapshot.value, serverId, row.id, row.projectId)
  void attempt(() => work.setArchived([file], !row.archived))
}
function openInNewTab(row: CloudDocumentRow) {
  const document = storedOf(row)
  // A tab behind this one, as a browser's Open in new tab leaves the page in front.
  if (document)
    void openStorageDocumentInNewTab(document, location.value, { activate: false }).catch(
      () => undefined
    )
}
function act(id: string, row: CloudDocumentRow) {
  if (id === 'copy-link') copyLink(row)
  else if (id === 'open-in-new-tab') openInNewTab(row)
  else if (id === 'duplicate') duplicate(row)
  else if (id === 'archive') setArchived(row)
  else if (id === 'move')
    openMoveDialog(place.value, {
      documentId: row.id,
      name: row.name,
      projectId: row.projectId ?? null
    })
  else if (id === 'library-workspace') void setLibraryReach(place.value, row.id, true)
  else if (id === 'library-team') void setLibraryReach(place.value, row.id, false)
}
watch(
  files.documents,
  (documents) => {
    for (const document of documents) void files.loadPreview(document.id)
  },
  { immediate: true }
)

// Forevector: this device's copies don't know their project, so offline they all show.
const listed = computed(() =>
  files.error.value
    ? fallback.value
    : files.documents.value.filter((document) =>
        inHomeScope(document.projectId, scope.value, browser.value)
      )
)
const canvasRows = computed<CloudDocumentRow[]>(() =>
  canvases.value
    .filter((canvas) => inHomeScope(canvas.projectId, scope.value, browser.value))
    .map((canvas) => ({
      id: canvas.id,
      name: canvas.name,
      kind: 'canvas',
      previewURL: null,
      editedAt: dates.relative(canvas.updatedAt),
      updatedAt: canvas.updatedAt,
      sync: 'synced',
      permission: workspace.role === 'viewer' ? 'view' : 'edit',
      projectId: canvas.projectId ?? null,
      // Home's archive holds files, not canvas projects (home/files/sources.ts).
      archivable: false
    }))
)
const fileRows = computed<CloudDocumentRow[]>(() =>
  listed.value.map((document) => ({
    id: document.id,
    name: document.name,
    kind: document.kind,
    previewURL: files.previewURL(document.id),
    editedAt: dates.relative(document.updatedAt),
    updatedAt: document.updatedAt,
    sync: cloudSyncState(
      metas.value.get(document.id) ?? null,
      uploadProgressByCanvas.value.has(document.id),
      online.value
    ),
    permission: workspace.role === 'viewer' ? 'view' : 'edit',
    libraryName: document.library?.name,
    projectId: document.projectId ?? null,
    libraryWorkspaceWide: document.library?.workspaceWide,
    owner: ownerOf(document.createdBy),
    ...archiveOf(document.id, document.projectId)
  }))
)
function archiveOf(id: string, projectId: string | null | undefined) {
  const { archived, archivable } = cloudFileArchive(work.snapshot.value, serverId, id, projectId)
  return { archived, archivable }
}
/**
 * Files and canvases in one list, the newest first. Forevector: archived files leave it, as Home's
 * list hides them until "Hiding archived" is switched off, where they unarchive.
 */
const rows = computed<CloudDocumentRow[]>(() =>
  [...fileRows.value, ...canvasRows.value]
    .filter((row) => !row.archived)
    .toSorted((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
)
const state = computed(() => {
  if (files.error.value) return online.value ? 'error' : 'offline'
  return files.loading.value && !files.documents.value.length ? 'loading' : 'ready'
})
const roles = computed(() => ({
  viewer: t.value.roleViewer,
  editor: t.value.roleEditor,
  admin: t.value.roleAdmin
}))

const matching = computed(() =>
  query
    ? rows.value.filter((row) => row.name.toLocaleLowerCase(locale.value).includes(query))
    : rows.value
)

/** Conflicts are resolved in the document, so Review opens the first one. */
function reviewConflicts() {
  const conflicted = rows.value.find((row) => row.sync === 'conflict')
  if (conflicted) open(conflicted)
}

const deleting = shallowRef<StorageDocument | null>(null)
/**
 * What deleting the asked-about document does, said again for a library, which leaves the
 * workspace with it; kept while the dialog animates closed.
 */
const deletingDescription = shallowRef<string>(t.value.homeTrashMoveDescription)
watch(deleting, (document) => {
  if (!document) return
  deletingDescription.value = document.library
    ? t.value.homeTrashLibraryDescription({ name: document.library.name })
    : t.value.homeTrashMoveDescription
})
// Forevector: a canvas has no copy on this device to sync, so the server trashes it at once. The
// dialog keeps its name while it animates closed.
const trashingCanvas = shallowRef<DocumentSummary | null>(null)
const trashCanvasOpen = ref(false)
function requestDelete(row: CloudDocumentRow) {
  const canvas = canvases.value.find((candidate) => candidate.id === row.id)
  if (canvas) {
    trashingCanvas.value = canvas
    trashCanvasOpen.value = true
    return
  }
  deleting.value = listed.value.find((candidate) => candidate.id === row.id) ?? null
}
function trashCanvas() {
  const canvas = trashingCanvas.value
  if (!canvas) return
  void trashCloudCanvas(serverId, canvas.id)
    .then(() => canvasesRevision.value++)
    .catch((error: unknown) => {
      console.error('[Cloud] Moving a canvas to Trash failed:', error)
      toast.error(fileMessages.value.deleteDocumentFailed({ name: canvas.name }))
    })
}

function open(row: CloudDocumentRow) {
  const server = findCloudServer(serverId)
  if (row.kind === 'canvas' && server) {
    void router.push(cloudCanvasPath({ server: server.url, documentId: row.id }))
    return
  }
  const document = listed.value.find((candidate) => candidate.id === row.id)
  if (!document) return
  // Opening reports its own failure.
  void openStorageDocumentInNewTab(document, location.value).catch(() => undefined)
}

/** Forevector: opens the file an activity row names, where it happened when its tab can say. */
async function openActivity(fileId: string, target: ActivityTarget | null) {
  const row = rows.value.find((candidate) => candidate.id === fileId)
  const document = listed.value.find((candidate) => candidate.id === fileId)
  if (!row) return
  if (row.kind === 'canvas' || !document) {
    open(row)
    return
  }
  // Opening reports its own failure.
  const store = await openStorageDocumentInNewTab(document, location.value).catch(() => null)
  if (store && target) await openActivityTarget(store, target)
}

/** The workspace's files, and the server's workspaces, which may have changed elsewhere too. */
function refresh() {
  void refreshHomeCloud({ fresh: true })
  void files.refresh()
  // Forevector: and its teams and projects.
  void loadWorkspaceBrowser(serverId, workspace.id)
}
</script>

<template>
  <FileBrowserTabs
    v-model:view="view"
    :tabs="tabs"
    :active="tab"
    :note="note"
    @select="chosenTab = $event"
  >
    <template #actions>
      <span v-if="usageLabel" :class="ui.toolNote()">{{ usageLabel }}</span>
      <!-- Forevector: the project's activity, in place of its files. -->
      <IconButton
        v-if="project"
        :label="activityCopy.activity"
        :class="ui.tool()"
        :active="activityShown"
        toggle
        data-test-id="home-project-activity"
        @click="activityShown = !activityShown"
      >
        <icon-lucide-activity class="size-4" />
      </IconButton>
      <IconButton
        v-if="!team"
        :label="t.homeMembers"
        :class="ui.tool()"
        @click="openWorkspaceMembers(serverId, workspace.id)"
      >
        <icon-lucide-users class="size-4" />
      </IconButton>
      <IconButton :label="common.refresh" :class="ui.tool()" @click="refresh">
        <icon-lucide-refresh-cw class="size-4" />
      </IconButton>
      <template v-if="team">
        <IconButton
          v-if="team.canManage"
          :label="teams.teamSettings"
          :class="ui.tool()"
          data-test-id="home-team-settings"
          @click="openNameDialog(place, { kind: 'team', team })"
        >
          <icon-lucide-settings-2 class="size-4" />
        </IconButton>
        <button
          v-if="team.canManage"
          type="button"
          :class="ui.primary()"
          data-test-id="home-team-invite"
          @click="openRoles(place, { kind: 'team', team })"
        >
          {{ fileMessages.invite }}
        </button>
        <button
          v-else-if="team.canJoin"
          type="button"
          :class="ui.primary()"
          @click="joinTeam(place, team)"
        >
          {{ teams.joinTeam }}
        </button>
      </template>
      <template v-else-if="project && project.canManage">
        <IconButton
          :label="teams.projectSettingsHeading"
          :class="ui.tool()"
          @click="openNameDialog(place, { kind: 'project', project })"
        >
          <icon-lucide-settings-2 class="size-4" />
        </IconButton>
        <button
          type="button"
          :class="ui.primary()"
          data-test-id="home-project-share"
          @click="openRoles(place, { kind: 'project', project })"
        >
          {{ t.share }}
        </button>
      </template>
    </template>
  </FileBrowserTabs>

  <template v-if="tab === 'projects'">
    <CloudProjectGrid
      v-if="projectGroups.length"
      v-model:view="view"
      :groups="projectGroups"
      @open="openProject"
    />
    <div v-else :class="ui.empty()">
      <p>{{ teams.noProjects }}</p>
      <AppButton
        v-if="team && team.canCreateProjects"
        variant="outline"
        class="mt-3"
        @click="openNameDialog(place, { kind: 'new-project', team })"
      >
        {{ teams.newProject }}
      </AppButton>
    </div>
  </template>
  <CloudTeamMembers
    v-else-if="tab === 'members' && team"
    :server-id="serverId"
    :team="team"
    @invite="openRoles(place, { kind: 'team', team })"
  />
  <ProjectActivity
    v-else-if="project && activityShown"
    :files="rows"
    :server-id="serverId"
    @open="openActivity"
  />
  <CloudWorkspaceView
    v-else
    v-model:view="view"
    :heading="workspace.name"
    :role="roles[workspace.role]"
    :documents="matching"
    :query="query"
    :state="state"
    :can-create="workspace.role !== 'viewer'"
    :can-delete="workspace.role !== 'viewer'"
    :actions="actions"
    @open="open"
    @delete="requestDelete"
    @refresh="refresh"
    @new-design="createInHomeScope(location)"
    @action="act"
    @rename="rename"
    @review-conflicts="reviewConflicts"
  />
  <DocumentDeleteDialog
    v-model:document="deleting"
    :location="location"
    :description="deletingDescription"
  />
  <AppConfirmationDialog
    v-model:open="trashCanvasOpen"
    :heading="fileMessages.deleteDocumentConfirmation({ name: trashingCanvas?.name ?? '' })"
    :description="t.homeTrashMoveDescription"
    :confirm-label="fileMessages.deleteDocument"
    tone="danger"
    @confirm="trashCanvas"
  />
</template>
