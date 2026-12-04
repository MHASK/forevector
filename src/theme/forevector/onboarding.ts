import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the first run, as Aura's SetupFlow (aura-shell `components/ui/onboarding.css` and
 * `cloud-onboarding.css`, `setup-flow.tsx`, `onboarding/OnboardingShell.tsx`):
 *
 * - `.ui-onboarding`: the whole window, on `--ui-bg`; its setup clears the window controls with
 *   56px above (onboarding.css:5-18).
 * - `.ui-cloud-setup`: the steps and the page side by side, 32px apart, padded 24 32
 *   (cloud-onboarding.css:1-10); under 1000px 24 apart and padded 24 with a 180px list, under
 *   700px the list above the page in a row (cloud-onboarding.css:300-336).
 * - `nav`: 208 wide, its steps 4 apart; a step is 32 tall, padded 6 8, radius 6, 14px muted, its
 *   number or a 12px check in a 20px slot at 12px; the current one on `--ui-hover` in the text
 *   colour at weight 500 (cloud-onboarding.css:11-44).
 * - `.ui-cloud-setup-page`: one column up to 672 wide, centred, 24 between its parts and 96 under
 *   them, rising 16px into place over .25s (none with reduced motion); its h1 24/32 at 480 with
 *   0.12px tracking, as Paper's page titles (paper-capture panel-spec § 20), with no picture over
 *   it; its header's line 16px on 1.6 in the muted colour 4 under it, `small` 12px muted
 *   (cloud-onboarding.css:45-77, 287-299).
 * - `.ui-cloud-agent-connections`: one bordered list (radius 8), rows padded 16 with 12 between an
 *   icon, a 14px label, a 12px muted note and a 14px end icon, a hairline between rows and
 *   `--ui-hover` under the pointer; a row that can't be pressed keeps still, and one waiting on
 *   another row's sign-in fades to half (cloud-onboarding.css:153-180, onboarding.css:20-38).
 * - `.ui-cloud-inline`: a row of parts 8 apart (cloud-patterns.css:1-7); `.ui-onboarding-section`
 *   a small label over the list it names, 8 apart (onboarding.css:76-82); `.ui-onboarding-form`
 *   fields 16 apart (onboarding.css:47-52); `.ui-onboarding-code` the code in mono, 6% open
 *   (onboarding.css:60-64); `.ui-alert-danger` with only its description: padded 12 16, radius 8,
 *   a red edge at 40%, the words 13px on 1.5 muted (interface.css:786-805).
 * - "Choose a file" is `.ui-cloud-repo-select`: full width, 36 tall, its icon at the far end,
 *   6 above and below (cloud-patterns.css:329-333, cloud-onboarding.css:139-141).
 */
export default {
  slots: {
    // Under dialogs (z-40 and up), so Settings and sign-in can open over it; over Home and tabs.
    root: 'fixed inset-0 z-[35] flex flex-col bg-canvas text-surface',
    // On the desktop the top 56px are the window's title bar: they drag it and keep its buttons.
    // Its height, and the room `setup` leaves under it, are OnboardingShell's: they stay at least
    // 56px on screen under the interface scale.
    bar: 'absolute inset-x-0 top-0 z-10 flex items-center',
    barEnd: 'ms-auto flex items-center',
    setup: [
      'relative flex min-h-0 flex-1 gap-8 overflow-auto bg-canvas px-8 pb-6',
      'max-[62.5rem]:gap-6 max-[62.5rem]:px-6 max-[43.75rem]:flex-col'
    ],
    nav: [
      'relative z-20 flex w-52 shrink-0 flex-col gap-1',
      'max-[62.5rem]:w-45 max-[43.75rem]:w-full max-[43.75rem]:flex-row max-[43.75rem]:flex-wrap'
    ],
    step: [
      'flex min-h-8 cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 py-1.5 text-start text-sm text-muted',
      'aria-[current=step]:bg-hover aria-[current=step]:font-medium aria-[current=step]:text-surface',
      'disabled:cursor-default max-[43.75rem]:text-xs',
      focusStyles.ring
    ],
    stepMark: 'grid w-5 shrink-0 place-items-center text-xs',
    stepCheck: 'size-3',
    page: [
      'relative z-20 mx-auto flex w-full max-w-[42rem] min-w-0 flex-col items-start gap-6 pb-24',
      'animate-in duration-250 ease-[cubic-bezier(0.23,1,0.32,1)] fade-in slide-in-from-bottom-4 motion-reduce:animate-none'
    ],
    title: 'm-0 text-2xl leading-8 font-[480] tracking-[0.0075rem] max-[43.75rem]:text-[1.375rem]',
    description: 'mt-1 text-base leading-[1.6] text-muted',
    small: 'text-xs text-muted',
    code: 'font-mono tracking-[0.06em] text-surface',
    inline: 'flex min-w-0 items-center gap-2',
    // An inline row as wide as the page, whose field (`grow`) takes the room its button leaves.
    inlineWide: 'flex w-full min-w-0 items-center gap-2',
    grow: 'min-w-0 flex-1',
    section: 'flex w-full flex-col gap-2',
    sectionHead: 'flex min-h-4 items-center justify-between',
    form: 'flex w-full flex-col gap-4',
    field: 'flex w-full flex-col gap-2',
    label: 'text-sm leading-5 font-[450]',

    rows: 'w-full divide-y divide-border overflow-hidden rounded-lg border border-border',
    row: [
      'group/row flex w-full cursor-pointer items-center bg-transparent p-4 text-start text-sm text-surface hover:bg-hover',
      'disabled:cursor-default disabled:hover:bg-transparent',
      focusStyles.ringInset
    ],
    rowInner: 'flex min-w-0 flex-1 items-center gap-3 group-data-[blocked]/row:opacity-50',
    rowIcon: 'flex size-4.5 shrink-0 items-center justify-center [&>svg]:size-4.5',
    rowLabel: 'min-w-0 flex-1 truncate text-sm',
    rowNote:
      'inline-flex min-w-0 shrink-0 items-center gap-1.5 text-xs whitespace-nowrap text-muted',
    rowEnd: 'size-3.5 shrink-0 text-muted',
    // A team's letter on Aura's card face, 20 round.
    avatar:
      'inline-grid size-5 shrink-0 place-items-center rounded-full bg-card text-[0.625rem] leading-none text-surface uppercase',

    choose: 'my-1.5 h-9 w-full justify-between',
    linkButton: 'h-auto p-0',
    legalLink: ['cursor-pointer text-(--fv-link) hover:text-surface', focusStyles.ring]
  }
} as const

/** Aura's danger alert with only its description, as `AppAlert`'s slots. */
export const onboardingAlert = {
  root: 'block w-full rounded-lg border-error-border bg-transparent px-4 py-3',
  icon: 'hidden',
  content: 'min-w-0',
  heading: 'text-[0.8125rem] leading-normal font-normal text-muted'
} as const
