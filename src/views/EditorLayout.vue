<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { onMounted, onScopeDispose, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'

import { provideLibraryAssetSource } from '@open-pencil/vue/controls/library-assets'

import { watchCloudAISetup } from '@/app/ai/providers/openpencil/setup'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { createAutomationCommandHandlers } from '@/app/automation/bridge/handlers'
import { startCloud } from '@/app/cloud/integration'
import { useAutosaveFeedback } from '@/app/document/autosave/feedback'
import { useDocumentCloseProtection } from '@/app/document/close/use'
import { endRecoverySession, startRecoverySession } from '@/app/document/recovery/session'
import { provideEditorStore, useFollowingEditorStore } from '@/app/editor/active-store'
import { startFrameEditors } from '@/app/forevector/activity/editing'
import { startHandoff } from '@/app/forevector/handoff/watch'
import { startReviews } from '@/app/forevector/reviews/watch'
import { checkForUpdateQuietly } from '@/app/forevector/updates'
import { startBranches } from '@/app/forevector/versions/app'
import { startTaskEditor } from '@/app/forevector/versions/board/editor'
import { startWorkStore } from '@/app/forevector/work/boot'
import { useLibraryService } from '@/app/libraries'
import { libraryManagerOpen, libraryManagerSection } from '@/app/libraries/manager'
import { watchLibraryUpdatesOnOpen } from '@/app/libraries/notice'
import { offerCrashReports } from '@/app/reports/crash'
import { commitFocusedField } from '@/app/shell/menu/save-actions'
import { useAppTheme } from '@/app/shell/theme'
import { toast } from '@/app/shell/ui'
import { useRestartApprovals } from '@/app/shell/updater/approvals'
import { useWebUpdates } from '@/app/shell/updater/web'
import { openSaveTo } from '@/app/storage/save-to/session'
import { kickSyncEngine } from '@/app/storage/sync'
import { prepareForReload } from '@/app/tabs'
import { CloudHosts } from '@/components/cloud/integration'
import OpenURLDialog from '@/components/document/open-url/OpenURLDialog.vue'
import UnsavedChangesDialog from '@/components/document/UnsavedChangesDialog.vue'
import GitHost from '@/components/forevector/git/GitHost.vue'
import SettingsWindow from '@/components/forevector/settings/SettingsWindow.vue'
import FileHistoryHost from '@/components/forevector/versions/history/FileHistoryHost.vue'
import ReviewWindow from '@/components/forevector/versions/review/ReviewWindow.vue'
import LibraryManagerDialog from '@/components/libraries/LibraryManagerDialog.vue'
import PublishLibraryDialog from '@/components/libraries/PublishLibraryDialog.vue'
import LibraryUpdateReviewDialog from '@/components/libraries/review/LibraryUpdateReviewDialog.vue'
import ReportDialogHost from '@/components/reports/ReportDialogHost.vue'
import SaveToHost from '@/components/save-to/SaveToHost.vue'
import AppShell from '@/components/shell/AppShell.vue'
import AppToaster from '@/components/shell/AppToaster.vue'
import VoiceCallAudio from '@/components/voice-call/VoiceCallAudio.vue'

/**
 * The editor app around its workspace: the services that run while it is open, such as Cloud
 * sessions, autosave, recovery, updates, and sync, and the dialogs any of its views can open.
 */
const router = useRouter()

provideEditorStore(useFollowingEditorStore())
provideLibraryAssetSource(useLibraryService().assetSource)
// Forevector: Home's Board and tasks read the synced work store, installed before Home draws.
onScopeDispose(startWorkStore())
// Forevector: branches: the auto-branch on device files' main, and each branch tab's edit stamps.
onScopeDispose(startBranches())
// Forevector: a top-level frame's open task, `#4` and its stage, after its name on the canvas, and
// each open branch's churn as it is edited.
onScopeDispose(startTaskEditor())
// Forevector: Ready for dev records who approved a layer, and an edit inside it after resets it.
onScopeDispose(startHandoff())
// Forevector: reviews keep their approval, reopen on a change after it, and sum up for Home.
onScopeDispose(startReviews())
// Forevector: who is editing inside a frame, on its title row.
onScopeDispose(startFrameEditors())
onScopeDispose(watchLibraryUpdatesOnOpen())
useAppTheme()
useDocumentCloseProtection()
useAutosaveFeedback()
useRestartApprovals()
useWebUpdates()
startRecoverySession()
useEventListener(window, 'pagehide', () => {
  // A field still being typed in, such as a slide's notes, writes what it shows first.
  commitFocusedField()
  void prepareForReload()
  endRecoverySession()
})
// A page restored from the back/forward cache runs on in the session it had.
useEventListener(window, 'pageshow', (event) => {
  if (event.persisted) startRecoverySession()
})

onMounted(() => {
  toast.setupGlobalErrorHandler()
  void offerCrashReports()
  // Forevector: a new version is a line in the main menu and on Home, never a window on its own.
  void checkForUpdateQuietly()
  void kickSyncEngine()
  onUnmounted(
    startCloud({
      leaveLinkAddress: () => router.isReady().then(() => router.replace('/')),
      saveTo: (store, serverId) => openSaveTo(store, { profileId: serverId }),
      handleAutomationRequest: createAutomationCommandHandlers(makeFigmaFromStore).handleRequest
    })
  )
  // Signing in to a Cloud plan with AI sets the models up, so nobody has to choose one.
  onUnmounted(watchCloudAISetup())
})
</script>

<template>
  <AppShell>
    <RouterView />
  </AppShell>
  <!-- Forevector: Settings as a page over the window, as Aura's, in place of the dialog. -->
  <SettingsWindow />
  <!-- Forevector: keeps merges and agent runs on this device for every file's version history. -->
  <FileHistoryHost />
  <!-- Forevector: a branch's Review page, Aura's pull request view, over the window. -->
  <ReviewWindow />
  <!-- Forevector: no AI setup modal; every "set up AI" opens Settings > AI (`openAISetup`). -->
  <SaveToHost />
  <!-- Forevector: files kept in a git folder, on the desktop app (app/forevector/git). -->
  <GitHost />
  <CloudHosts />
  <UnsavedChangesDialog />
  <OpenURLDialog />
  <LibraryManagerDialog v-model="libraryManagerOpen" :initial-section="libraryManagerSection" />
  <PublishLibraryDialog />
  <LibraryUpdateReviewDialog />
  <!-- Forevector: no usage-stats corner card; stats are opt-in, asked once in the first run. -->
  <!-- Forevector: no campaign prompts, such as the donation ask; none ship. -->
  <ReportDialogHost />
  <AppToaster />
  <VoiceCallAudio />
</template>
