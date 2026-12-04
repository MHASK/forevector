import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the parts of connecting AI that the first run's rows (`theme/forevector/onboarding.ts`)
 * don't already draw, from Aura's first-run Agents step (aura-shell `ConnectAgentScreen.tsx`):
 *
 * - `.ui-cloud-setup-missing`: a bordered box (radius 8, padded 16) saying what is missing, its
 *   words 13px with 12 under them (cloud-onboarding.css:271-280); the command on `--ui-muted`,
 *   padded 10, 12px mono, scrolling sideways (cloud-onboarding.css:251-257, onboarding.css:37-46),
 *   its Copy beside it; under it `.ui-cloud-note`, 11px on 1.6 muted (cloud-patterns.css:442-449).
 * - "More providers" is a ghost xs button on the section's label line, muted, pulled 4 up and down
 *   and 8 to the end so the line keeps its 16px.
 * - In the chat (the board "Agent chat, no AI connected"), "More options in Settings" is a 12px
 *   muted link with a 12px arrow, 2 apart, centred under the rows.
 */
export default {
  slots: {
    root: 'flex w-full flex-col gap-6',
    chat: 'flex w-full flex-col gap-4',
    more: '-my-1 -me-2 text-muted',
    missing: 'w-full rounded-lg border border-border p-4',
    missingText: 'mb-3 text-[0.8125rem] leading-5',
    command: 'flex w-full min-w-0 items-center gap-2',
    code: 'min-w-0 flex-1 overflow-x-auto bg-muted-fill p-2.5 font-mono text-xs leading-4 whitespace-pre',
    note: 'mt-3 flex items-center gap-1.5 text-[0.6875rem] leading-[1.6] text-muted',
    error: 'text-xs leading-4 text-error',
    presets: 'flex flex-wrap items-center gap-1',
    settingsLink: [
      'inline-flex cursor-pointer items-center gap-0.5 self-center bg-transparent text-xs leading-4 text-muted hover:text-surface',
      '[&>svg]:size-3',
      focusStyles.ring
    ],
    rowCheck: 'size-[0.9375rem] shrink-0 text-surface',
    // The agent pane is narrow: the note gives way to the name, as the name does to it.
    chatNote: 'inline-flex min-w-0 shrink items-center gap-1.5 truncate text-xs text-muted'
  }
} as const
