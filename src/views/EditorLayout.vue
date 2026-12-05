<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { defineAsyncComponent, onMounted, onScopeDispose, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'

import { provideLibraryAssetSource } from '@onnich/vue/controls/library-assets'

import { watchCloudAISetup } from '@/app/ai/providers/onnich/setup'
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
import { canSelfUpdate } from '@/app/tauri/capabilities'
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
const UpdateToasts = canSelfUpdate()
  ? defineAsyncComponent(() => import('@/components/forevector/update-flow/UpdateToasts.vue'))
  : null

provideEditorStore(useFollowingEditorStore())
provideLibraryAssetSource(useLibraryService().assetSource)
// Home's Board and tasks read the synced work store, installed before Home draws.
onScopeDispose(startWorkStore())
// Branches: the auto-branch on device files' main, and each branch tab's edit stamps.
onScopeDispose(startBranches())
// A top-level frame's open task, `#4` and its stage, after its name on the canvas, and
// each open branch's churn as it is edited.
onScopeDispose(startTaskEditor())
// Ready for dev records who approved a layer, and an edit inside it after resets it.
onScopeDispose(startHandoff())
// Reviews keep their approval, reopen on a change after it, and sum up for Home.
onScopeDispose(startReviews())
// Who is editing inside a frame, on its title row.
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
  <!-- Settings as a page over the window, as Aura's, in place of the dialog. -->
  <SettingsWindow />
  <!-- Keeps merges and agent runs on this device for every file's version history. -->
  <FileHistoryHost />
  <!-- A branch's Review page, Aura's pull request view, over the window. -->
  <ReviewWindow />
  <!-- No AI setup modal; every "set up AI" opens Settings > AI (`openAISetup`). -->
  <SaveToHost />
  <!-- Files kept in a git folder, on the desktop app (app/forevector/git). -->
  <GitHost />
  <CloudHosts />
  <UnsavedChangesDialog />
  <OpenURLDialog />
  <LibraryManagerDialog v-model="libraryManagerOpen" :initial-section="libraryManagerSection" />
  <PublishLibraryDialog />
  <LibraryUpdateReviewDialog />
  <!-- No usage-stats corner card; stats are opt-in, asked once in the first run. -->
  <!-- No campaign prompts, such as the donation ask; none ship. -->
  <ReportDialogHost />
  <AppToaster>
    <!-- Check for Updates… as toasts, loaded only where the app updates itself. -->
    <component :is="UpdateToasts" v-if="UpdateToasts" />
  </AppToaster>
  <VoiceCallAudio />
</template>
