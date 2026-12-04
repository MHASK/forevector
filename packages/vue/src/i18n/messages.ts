import type { Messages, TranslationsJSON } from '@nanostores/i18n'
import { mapValues } from 'es-toolkit'

import { i18n } from '#vue/i18n/create'
import { aiMessageDefaults } from '#vue/i18n/messages/ai'
// Forevector: the agent chat's composer, and connecting AI.
import { aiComposerMessageDefaults } from '#vue/i18n/messages/ai/composer'
import { aiConnectMessageDefaults } from '#vue/i18n/messages/ai/connect'
// Forevector: skills from more places, and MCP servers on this computer, for every agent.
import { aiExtensionsMessageDefaults } from '#vue/i18n/messages/ai/extensions'
import { automationMessageDefaults } from '#vue/i18n/messages/automation'
import { cloudMessageDefaults } from '#vue/i18n/messages/cloud/editor'
import { cloudEmbedMessageDefaults } from '#vue/i18n/messages/cloud/embed'
import { cloudPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal'
import { appPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/apps'
import { communityPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/community'
import { personPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/person'
import { planPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/plan'
import { requestPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/requests'
import { accessTokenPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/tokens'
import { cloudSetupMessageDefaults } from '#vue/i18n/messages/cloud/setup'
import { cloudTeamsMessageDefaults } from '#vue/i18n/messages/cloud/teams'
import { codeMessageDefaults } from '#vue/i18n/messages/code'
import { collaborationMessageDefaults } from '#vue/i18n/messages/collaboration'
import { commandMessageDefaults } from '#vue/i18n/messages/commands'
import { commentMessageDefaults } from '#vue/i18n/messages/comments'
// Forevector: comments on the canvas: pins, cards, the composer, "Discard changes?".
import { commentsCanvasMessageDefaults } from '#vue/i18n/messages/comments/canvas'
// Forevector: one message of a comment thread: reactions, editing, the emoji picker.
import { commentsMessageMessageDefaults } from '#vue/i18n/messages/comments/message'
// Forevector: the comments sidebar in Paper's words.
import { commentsPanelMessageDefaults } from '#vue/i18n/messages/comments/panel'
import { commonMessageDefaults } from '#vue/i18n/messages/common'
import { credentialsMessageDefaults } from '#vue/i18n/messages/credentials'
import { designCheckMessageDefaults } from '#vue/i18n/messages/design-check'
import { diagnosticsMessageDefaults } from '#vue/i18n/messages/diagnostics'
import { editorMessageDefaults } from '#vue/i18n/messages/editor'
import { figJamMessageDefaults } from '#vue/i18n/messages/figjam'
import { filesMessageDefaults } from '#vue/i18n/messages/files'
import { fontsMessageDefaults } from '#vue/i18n/messages/fonts'
import { mediaMessageDefaults } from '#vue/i18n/messages/media'
import { menuMessageDefaults } from '#vue/i18n/messages/menu'
import { pageMessageDefaults } from '#vue/i18n/messages/pages'
import { panelMessageDefaults } from '#vue/i18n/messages/panels'
import { behaviourPanelMessageDefaults } from '#vue/i18n/messages/panels/behaviours'
import { exportPanelMessageDefaults } from '#vue/i18n/messages/panels/export'
import { inspectPanelMessageDefaults } from '#vue/i18n/messages/panels/inspect'
// Forevector: Swap instance, Reset, component descriptions (instance essentials).
import { instancesPanelMessageDefaults } from '#vue/i18n/messages/panels/instances'
import { libraryPanelMessageDefaults } from '#vue/i18n/messages/panels/libraries'
// Forevector: a file's design memory (Brand, Memory).
import { memoryPanelMessageDefaults } from '#vue/i18n/messages/panels/memory'
import { pickerPanelMessageDefaults } from '#vue/i18n/messages/panels/pickers'
// Forevector: the Prototype tab and the prototype player.
import { prototypePanelMessageDefaults } from '#vue/i18n/messages/panels/prototype'
import { searchPanelMessageDefaults } from '#vue/i18n/messages/panels/search'
import { stylesPanelMessageDefaults } from '#vue/i18n/messages/panels/styles'
import { typographyPanelMessageDefaults } from '#vue/i18n/messages/panels/typography'
import { permissionMessageDefaults } from '#vue/i18n/messages/permission'
import { recoveryMessageDefaults } from '#vue/i18n/messages/recovery'
import { renameMessageDefaults } from '#vue/i18n/messages/rename'
// Forevector: reviews, in the editor and on Home.
import { reviewsEditorMessageDefaults } from '#vue/i18n/messages/reviews/editor'
import { reviewsHomeMessageDefaults } from '#vue/i18n/messages/reviews/home'
import { reviewsPanelMessageDefaults } from '#vue/i18n/messages/reviews/panel'
import { settingsMessageDefaults } from '#vue/i18n/messages/settings'
import { shapeMessageDefaults } from '#vue/i18n/messages/shapes'
import { slideMessageDefaults } from '#vue/i18n/messages/slides'
import { statusMessageDefaults } from '#vue/i18n/messages/statuses'
import { storageMessageDefaults } from '#vue/i18n/messages/storage'
import { toolMessageDefaults } from '#vue/i18n/messages/tools'
import { updatesMessageDefaults } from '#vue/i18n/messages/updates'
import { variableEasingMessageDefaults } from '#vue/i18n/messages/variables/easing'
import { variablesMessageDefaults } from '#vue/i18n/messages/variables/panel'
import { variableTypeMessageDefaults } from '#vue/i18n/messages/variables/types'
// Forevector: the welcome file made after the first run.
import { welcomeMessageDefaults } from '#vue/i18n/messages/welcome'
// Forevector: a file's Activity tab.
import { workActivityMessageDefaults } from '#vue/i18n/messages/work/activity'
import { workAgentMessageDefaults } from '#vue/i18n/messages/work/agent'
// Forevector: files kept in a git folder.
import { workGitMessageDefaults } from '#vue/i18n/messages/work/git'
import { workHomeMessageDefaults } from '#vue/i18n/messages/work/home'
// Forevector: where a team file lives.
import { workRoomAccessMessageDefaults } from '#vue/i18n/messages/work/room-access'
import { workSyncMessageDefaults } from '#vue/i18n/messages/work/sync'
import { workTasksMessageDefaults } from '#vue/i18n/messages/work/tasks'
import { workTeamFilesMessageDefaults } from '#vue/i18n/messages/work/team-files'
import { workVersionsMessageDefaults } from '#vue/i18n/messages/work/versions'

/**
 * Every namespace's English messages, named by the path of its file under `messages/`, which is
 * also where each locale keeps its translations (`locales/<locale>/<namespace>.json`).
 */
export const messageDefaults = {
  ai: aiMessageDefaults,
  'ai/composer': aiComposerMessageDefaults,
  'ai/connect': aiConnectMessageDefaults,
  'ai/extensions': aiExtensionsMessageDefaults,
  automation: automationMessageDefaults,
  'cloud/editor': cloudMessageDefaults,
  'cloud/embed': cloudEmbedMessageDefaults,
  'cloud/portal': cloudPortalMessageDefaults,
  'cloud/portal/apps': appPortalMessageDefaults,
  'cloud/portal/community': communityPortalMessageDefaults,
  'cloud/portal/person': personPortalMessageDefaults,
  'cloud/portal/plan': planPortalMessageDefaults,
  'cloud/portal/requests': requestPortalMessageDefaults,
  'cloud/portal/tokens': accessTokenPortalMessageDefaults,
  // Forevector: setting up and joining workspaces.
  'cloud/setup': cloudSetupMessageDefaults,
  'cloud/teams': cloudTeamsMessageDefaults,
  code: codeMessageDefaults,
  collaboration: collaborationMessageDefaults,
  commands: commandMessageDefaults,
  comments: commentMessageDefaults,
  'comments/canvas': commentsCanvasMessageDefaults,
  'comments/panel': commentsPanelMessageDefaults,
  'comments/message': commentsMessageMessageDefaults,
  common: commonMessageDefaults,
  credentials: credentialsMessageDefaults,
  'design-check': designCheckMessageDefaults,
  diagnostics: diagnosticsMessageDefaults,
  editor: editorMessageDefaults,
  figjam: figJamMessageDefaults,
  files: filesMessageDefaults,
  fonts: fontsMessageDefaults,
  media: mediaMessageDefaults,
  menu: menuMessageDefaults,
  pages: pageMessageDefaults,
  panels: panelMessageDefaults,
  'panels/behaviours': behaviourPanelMessageDefaults,
  'panels/export': exportPanelMessageDefaults,
  'panels/inspect': inspectPanelMessageDefaults,
  'panels/instances': instancesPanelMessageDefaults,
  'panels/libraries': libraryPanelMessageDefaults,
  'panels/memory': memoryPanelMessageDefaults,
  'panels/pickers': pickerPanelMessageDefaults,
  'panels/prototype': prototypePanelMessageDefaults,
  'panels/search': searchPanelMessageDefaults,
  'panels/styles': stylesPanelMessageDefaults,
  'panels/typography': typographyPanelMessageDefaults,
  permission: permissionMessageDefaults,
  recovery: recoveryMessageDefaults,
  rename: renameMessageDefaults,
  settings: settingsMessageDefaults,
  shapes: shapeMessageDefaults,
  slides: slideMessageDefaults,
  statuses: statusMessageDefaults,
  storage: storageMessageDefaults,
  tools: toolMessageDefaults,
  updates: updatesMessageDefaults,
  'variables/easing': variableEasingMessageDefaults,
  'variables/panel': variablesMessageDefaults,
  'variables/types': variableTypeMessageDefaults,
  welcome: welcomeMessageDefaults,
  'work/activity': workActivityMessageDefaults,
  'work/agent': workAgentMessageDefaults,
  'work/git': workGitMessageDefaults,
  'work/home': workHomeMessageDefaults,
  'work/room-access': workRoomAccessMessageDefaults,
  'work/sync': workSyncMessageDefaults,
  'work/tasks': workTasksMessageDefaults,
  'work/team-files': workTeamFilesMessageDefaults,
  'work/versions': workVersionsMessageDefaults,
  'reviews/editor': reviewsEditorMessageDefaults,
  'reviews/home': reviewsHomeMessageDefaults,
  'reviews/panel': reviewsPanelMessageDefaults
} as const

export type MessageNamespace = keyof typeof messageDefaults

/** A locale's translations: a file for every namespace, each with some of its messages. */
export type LocaleTranslations = Record<MessageNamespace, TranslationsJSON>

type MessageStores = {
  readonly [Namespace in MessageNamespace]: Messages<(typeof messageDefaults)[Namespace]>
}

/** Each namespace's messages in the current locale, as a store. */
export const messageStores = mapValues(messageDefaults, (defaults, namespace) =>
  i18n(namespace, defaults)
) as MessageStores
