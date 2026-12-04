import { SHORTCUT_SHEET_KEYS } from '@/app/forevector/editing/keys'

import type { AppMenuActionItem, AppMenuGroupSchema } from './types'

/** Check for Updates…, where each platform expects it: the macOS application menu, otherwise Help. */
export const CHECK_UPDATES_MENU_ITEM = {
  id: 'check-updates',
  label: 'Check for Updates…'
} satisfies AppMenuActionItem

/** The Help menu: documentation, the tour, updates outside macOS, reports and diagnostics, and the community. */
export const HELP_MENU: AppMenuGroupSchema = {
  // Last, where every platform expects it; macOS adds its menu search here (`desktop/src/menu`).
  label: 'Help',
  items: [
    {
      id: 'help-docs',
      label: 'Tomadora Documentation',
      // Forevector: only while the build names published guides (`DOCS_URL`).
      feature: 'docs',
      handler: 'shell',
      palette: { keywords: ['docs', 'guide', 'manual', 'help'] }
    },
    // Forevector: the app's own sheet of every key (forevector/shortcuts), not a web page.
    {
      id: 'help-shortcuts',
      label: 'Keyboard Shortcuts',
      shortcut: SHORTCUT_SHEET_KEYS,
      handler: 'shell',
      palette: { keywords: ['hotkeys', 'keys', 'shortcuts'] }
    },
    {
      id: 'help-whats-new',
      label: 'What’s New',
      handler: 'shell',
      palette: { keywords: ['release notes', 'changelog', 'version', 'updates'] }
    },
    // Forevector: the welcome file (forevector/welcome), under the tour's id.
    {
      id: 'open-tour',
      label: 'Open Welcome File',
      handler: 'shell',
      palette: { keywords: ['welcome', 'tour', 'start', 'learn', 'guide'] }
    },
    {
      ...CHECK_UPDATES_MENU_ITEM,
      feature: 'self-update',
      handler: 'shell',
      palette: { keywords: ['update', 'upgrade', 'version', 'nightly'] }
    },
    { type: 'separator' },
    {
      id: 'report-problem',
      label: 'Report a Problem…',
      handler: 'shell',
      palette: { keywords: ['bug', 'issue', 'feedback', 'crash', 'support'] }
    },
    {
      id: 'diagnostics',
      label: 'Diagnostics…',
      handler: 'shell',
      palette: { keywords: ['log', 'report', 'bug', 'problem', 'troubleshoot'] }
    },
    { type: 'separator' },
    {
      id: 'help-community',
      label: 'Community on Discord',
      // Forevector: only while the build names a community (`COMMUNITY_URL`).
      feature: 'community',
      handler: 'shell',
      palette: { keywords: ['discord', 'chat', 'community', 'ask'] }
    },
    {
      id: 'help-github',
      label: 'Tomadora on GitHub',
      handler: 'shell',
      palette: { keywords: ['github', 'source', 'code', 'repository'] }
    },
    {
      id: 'support-openpencil',
      feature: 'donation',
      label: 'Support Tomadora…',
      handler: 'shell',
      palette: { keywords: ['donate', 'donation', 'sponsor', 'fund', 'tip'] }
    }
  ]
}
