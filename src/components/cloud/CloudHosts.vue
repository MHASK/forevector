<script setup lang="ts">
import WorkspaceSetupHost from '@/components/forevector/workspace/WorkspaceSetupHost.vue'
import WorkspaceWindow from '@/components/forevector/workspace/WorkspaceWindow.vue'

import CloudConnectHost from './connect/CloudConnectHost.vue'
import CloudDraftSaveHost from './draft/CloudDraftSaveHost.vue'
import CloudInvitationHost from './invitation/CloudInvitationHost.vue'
import CloudReportHost from './report/CloudReportHost.vue'
import CloudShareHost from './share/CloudShareHost.vue'
// Forevector: teams, projects, groups, and workspace settings.
import CloudTeamsHost from './teams/CloudTeamsHost.vue'

/**
 * Cloud's app-wide dialogs: connecting a server, keeping a file without an account, invitations,
 * sharing the open document, reporting a shared one, and managing workspaces.
 */
</script>

<template>
  <CloudConnectHost />
  <CloudDraftSaveHost />
  <CloudInvitationHost />
  <CloudShareHost />
  <CloudReportHost />
  <!-- Forevector: setting up, joining, and managing a workspace happen in full-window pages, not dialogs. -->
  <WorkspaceSetupHost />
  <WorkspaceWindow />
  <CloudTeamsHost />
</template>
