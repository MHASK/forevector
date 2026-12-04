import type { LocaleTranslations } from '#vue/i18n/messages'

import ai from './ai.json'
import aiComposer from './ai/composer.json'
import aiConnect from './ai/connect.json'
import aiExtensions from './ai/extensions.json'
import automation from './automation.json'
import cloudEditor from './cloud/editor.json'
import cloudEmbed from './cloud/embed.json'
import cloudPortal from './cloud/portal.json'
import cloudPortalApps from './cloud/portal/apps.json'
import cloudPortalCommunity from './cloud/portal/community.json'
import cloudPortalPerson from './cloud/portal/person.json'
import cloudPortalPlan from './cloud/portal/plan.json'
import cloudPortalRequests from './cloud/portal/requests.json'
import cloudPortalTokens from './cloud/portal/tokens.json'
import cloudSetup from './cloud/setup.json'
import cloudTeams from './cloud/teams.json'
import code from './code.json'
import collaboration from './collaboration.json'
import commands from './commands.json'
import comments from './comments.json'
import commentsCanvas from './comments/canvas.json'
import commentsMessage from './comments/message.json'
import commentsPanel from './comments/panel.json'
import common from './common.json'
import credentials from './credentials.json'
import designCheck from './design-check.json'
import diagnostics from './diagnostics.json'
import editor from './editor.json'
import figjam from './figjam.json'
import files from './files.json'
import fonts from './fonts.json'
import media from './media.json'
import menu from './menu.json'
import pages from './pages.json'
import panels from './panels.json'
import panelsBehaviours from './panels/behaviours.json'
import panelsExport from './panels/export.json'
import panelsInspect from './panels/inspect.json'
import panelsInstances from './panels/instances.json'
import panelsLibraries from './panels/libraries.json'
import panelsMemory from './panels/memory.json'
import panelsPickers from './panels/pickers.json'
import panelsPrototype from './panels/prototype.json'
import panelsSearch from './panels/search.json'
import panelsStyles from './panels/styles.json'
import panelsTypography from './panels/typography.json'
import permission from './permission.json'
import recovery from './recovery.json'
import rename from './rename.json'
import reviewsEditor from './reviews/editor.json'
import reviewsHome from './reviews/home.json'
import reviewsPanel from './reviews/panel.json'
import settings from './settings.json'
import shapes from './shapes.json'
import slides from './slides.json'
import statuses from './statuses.json'
import storage from './storage.json'
import tools from './tools.json'
import updates from './updates.json'
import variablesEasing from './variables/easing.json'
import variablesPanel from './variables/panel.json'
import variablesTypes from './variables/types.json'
import welcome from './welcome.json'
// Forevector: a file's Activity tab.
import workActivity from './work/activity.json'
import workAgent from './work/agent.json'
import workGit from './work/git.json'
import workHome from './work/home.json'
import workRoomAccess from './work/room-access.json'
import workSync from './work/sync.json'
import workTasks from './work/tasks.json'
import workTeamFiles from './work/team-files.json'
import workVersions from './work/versions.json'

export default {
  ai,
  'ai/composer': aiComposer,
  'ai/connect': aiConnect,
  'ai/extensions': aiExtensions,
  automation,
  'cloud/editor': cloudEditor,
  'cloud/embed': cloudEmbed,
  'cloud/portal': cloudPortal,
  'cloud/portal/apps': cloudPortalApps,
  'cloud/portal/community': cloudPortalCommunity,
  'cloud/portal/person': cloudPortalPerson,
  'cloud/portal/plan': cloudPortalPlan,
  'cloud/portal/requests': cloudPortalRequests,
  'cloud/portal/tokens': cloudPortalTokens,
  'cloud/setup': cloudSetup,
  'cloud/teams': cloudTeams,
  code,
  collaboration,
  commands,
  comments,
  'comments/canvas': commentsCanvas,
  'comments/message': commentsMessage,
  'comments/panel': commentsPanel,
  common,
  credentials,
  'design-check': designCheck,
  diagnostics,
  editor,
  figjam,
  files,
  fonts,
  media,
  menu,
  pages,
  panels,
  'panels/behaviours': panelsBehaviours,
  'panels/export': panelsExport,
  'panels/inspect': panelsInspect,
  'panels/instances': panelsInstances,
  'panels/libraries': panelsLibraries,
  'panels/memory': panelsMemory,
  'panels/pickers': panelsPickers,
  'panels/prototype': panelsPrototype,
  'panels/search': panelsSearch,
  'panels/styles': panelsStyles,
  'panels/typography': panelsTypography,
  permission,
  recovery,
  rename,
  settings,
  shapes,
  slides,
  statuses,
  storage,
  tools,
  updates,
  'variables/easing': variablesEasing,
  'variables/panel': variablesPanel,
  'variables/types': variablesTypes,
  welcome,
  'work/activity': workActivity,
  'work/agent': workAgent,
  'work/git': workGit,
  'work/home': workHome,
  'reviews/editor': reviewsEditor,
  'reviews/home': reviewsHome,
  'reviews/panel': reviewsPanel,
  'work/room-access': workRoomAccess,
  'work/sync': workSync,
  'work/tasks': workTasks,
  'work/team-files': workTeamFiles,
  'work/versions': workVersions
} satisfies LocaleTranslations
