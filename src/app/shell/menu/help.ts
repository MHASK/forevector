import type { Ref } from 'vue'

import { donate } from '@/app/donation'
import { toggleShortcutSheet } from '@/app/forevector/shortcuts/sheet'
import { requestUpdateCheck } from '@/app/forevector/update-flow/request'
import { openWelcomeFileFromMenu } from '@/app/forevector/welcome/file'
import { openReportDialog, REPORTS_ENABLED } from '@/app/reports/state'
import { APP_VERSION } from '@/app/runtime/version'
import { openSettingsDialog } from '@/app/settings/dialog'
import { detectEnvironment } from '@/app/shell/support/gate'
import { problemReportIssueURL, type EditorSite } from '@/app/shell/support/guidance'
import { openExternalLink } from '@/app/shell/ui'
import type { UpdaterMessages } from '@/app/shell/updater/messages'
import {
  COMMUNITY_URL,
  DOCS_URL,
  IS_CLOUD_SITE,
  releaseNotesURL,
  REPOSITORY_URL,
  WEB_APP_ORIGIN
} from '@/constants'

function open(url: string | undefined) {
  // A guide the build has none of opens nothing; its item is hidden (`docs`).
  if (url === undefined) return
  openExternalLink(url).catch((error: unknown) => {
    console.warn('[Menu] Failed to open a link', error)
  })
}

/** Where this editor was loaded from, for the bug report's platform. */
function editorSite(): EditorSite {
  if (IS_CLOUD_SITE) return 'cloud'
  return globalThis.location.origin === WEB_APP_ORIGIN ? 'web-app' : 'other'
}

/**
 * Report a Problem: the app's own dialog where the build sends reports, which official releases
 * do; elsewhere, such as a self-hosted Cloud's editor or a build from source, the bug report form
 * on GitHub with the version and platform filled in.
 */
function reportProblem() {
  if (REPORTS_ENABLED) {
    openReportDialog()
    return
  }
  void detectEnvironment().then((env) => open(problemReportIssueURL(env, editorSite())))
}

/**
 * The Help menu's actions, the same in the web app's menu, the command palette, and the desktop
 * app's, with Check for Updates… also run from the macOS application menu.
 */
export function createHelpMenuActions(_updates: Ref<UpdaterMessages>): Record<string, () => void> {
  return {
    'help-docs': () => open(DOCS_URL),
    // The keyboard shortcuts sheet, in the app (forevector/shortcuts/sheet).
    'help-shortcuts': toggleShortcutSheet,
    'help-whats-new': () => open(releaseNotesURL(APP_VERSION)),
    // The welcome file stands in for the tour, which needs the official server.
    'open-tour': openWelcomeFileFromMenu,
    // Answered by the update toasts on this window (forevector/update-flow).
    'check-updates': requestUpdateCheck,
    'report-problem': reportProblem,
    diagnostics: () => openSettingsDialog('diagnostics'),
    'help-community': () => open(COMMUNITY_URL),
    'help-github': () => open(REPOSITORY_URL),
    'support-onnich': () => donate('menu')
  }
}
