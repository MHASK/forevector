import { defineComponent } from 'vue'

/** A Cloud component in a build without Cloud (`VITE_ONNICH_CLOUD=off`): it renders nothing. */
function absent(name: string) {
  return defineComponent({ name, inheritAttrs: false, render: () => null })
}

export const CloudSharedSection = absent('CloudSharedSection')
export const CloudTrashSection = absent('CloudTrashSection')
export const CloudWorkspaceSection = absent('CloudWorkspaceSection')
export const CloudSettingsSection = absent('CloudSettingsSection')
export const CloudHosts = absent('CloudHosts')
export const CloudCreditsBanner = absent('CloudCreditsBanner')
export const CloudCommunityBanner = absent('CloudCommunityBanner')
export const CloudEditorUpdateBanner = absent('CloudEditorUpdateBanner')
export const CloudMovingBanner = absent('CloudMovingBanner')
export const CloudAgentPairingSection = absent('CloudAgentPairingSection')
export const CloudShareButton = absent('CloudShareButton')
export const CloudDocumentStatusHost = absent('CloudDocumentStatusHost')
export const CloudReportButton = absent('CloudReportButton')
export const CloudVersionDialog = absent('CloudVersionDialog')
export const CloudVersionHistory = absent('CloudVersionHistory')
// A workspace's places, teams and projects, and switcher items in Home's sidebar.
export const CloudWorkspaceTree = absent('CloudWorkspaceTree')
export const CloudWorkspacePlaces = absent('CloudWorkspacePlaces')
export const CloudWorkspaceMenu = absent('CloudWorkspaceMenu')
// Sharing and saving a canvas project on a team server, outside the editor.
export const CloudDocumentShareDialog = absent('CloudDocumentShareDialog')
export const CloudSaveToTeamDialog = absent('CloudSaveToTeamDialog')
// The first run's sign-in step, which signs in to a team server.
export const CloudOnboardingSignIn = absent('CloudOnboardingSignIn')
