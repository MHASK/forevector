/**
 * Every Cloud component the rest of the app shows. A build with `VITE_ONNICH_CLOUD=off`
 * resolves this module to `./off`, where each renders nothing, so Cloud's components stay out of
 * that build; components outside Cloud's folders import Cloud only from here.
 */
export { default as CloudSharedSection } from '@/components/home/cloud/CloudSharedSection.vue'
export { default as CloudTrashSection } from '@/components/home/cloud/CloudTrashSection.vue'
export { default as CloudWorkspaceSection } from '@/components/home/cloud/CloudWorkspaceSection.vue'
export { default as CloudSettingsSection } from '@/components/settings/cloud/CloudSettingsSection.vue'
export { default as CloudHosts } from '../CloudHosts.vue'
export { default as CloudCreditsBanner } from '../credits/CloudCreditsBanner.vue'
export { default as CloudCommunityBanner } from '../community/CloudCommunityBanner.vue'
export { default as CloudEditorUpdateBanner } from '../update/CloudEditorUpdateBanner.vue'
export { default as CloudMovingBanner } from '../moving/CloudMovingBanner.vue'
export { default as CloudAgentPairingSection } from '../pairing/CloudAgentPairingSection.vue'
export { default as CloudShareButton } from '../share/CloudShareButton.vue'
export { default as CloudDocumentStatusHost } from '../status/CloudDocumentStatusHost.vue'
export { default as CloudReportButton } from '../report/CloudReportButton.vue'
export { default as CloudVersionDialog } from '../versions/CloudVersionDialog.vue'
export { default as CloudVersionHistory } from '../versions/CloudVersionHistory.vue'
// A workspace's places, teams and projects, and switcher items in Home's sidebar.
export { default as CloudWorkspaceTree } from '../teams/CloudWorkspaceTree.vue'
export { default as CloudWorkspacePlaces } from '../teams/CloudWorkspacePlaces.vue'
export { default as CloudWorkspaceMenu } from '../teams/CloudWorkspaceMenu.vue'
// Sharing and saving a canvas project on a team server, outside the editor.
export { default as CloudDocumentShareDialog } from '../canvas/CloudDocumentShareDialog.vue'
export { default as CloudSaveToTeamDialog } from '../canvas/CloudSaveToTeamDialog.vue'
// The first run's sign-in step, which signs in to a team server.
export { default as CloudOnboardingSignIn } from '@/components/forevector/onboarding/OnboardingSignIn.vue'
