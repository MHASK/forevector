/**
 * Forevector: the parts the workspace setup adds to the first run's frame
 * (`theme/forevector/onboarding.ts`), on its measures: fields and rows as wide as the page, 8
 * apart, the small text 12px muted, a problem in the error colour under its field.
 */
export default {
  slots: {
    // The way out, at the end of the title bar's 56px, before Windows' own buttons.
    close: 'me-4',
    // One row per person: the address takes the room the role and Remove leave it.
    invites: 'flex w-full flex-col gap-2',
    invite: 'flex w-full min-w-0 flex-col gap-1',
    inviteLine: 'flex w-full min-w-0 items-center gap-2',
    inviteRole: 'w-28 shrink-0',
    // Where Remove stands on the rows that offer none, so every row's field ends in one place.
    removeSpace: 'size-8 shrink-0',
    problem: 'text-xs text-error',
    // Sent invitations, one per row of the setup's bordered list.
    sentEmail: 'min-w-0 flex-1 truncate text-sm',
    actions: 'flex min-w-0 flex-wrap items-center gap-2'
  }
} as const
