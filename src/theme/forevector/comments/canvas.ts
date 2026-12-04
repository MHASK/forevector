import { focusStyles } from '@open-pencil/theme'

import { floatingSurface } from '@/theme/overlay'

/** A 24px icon button in a card's header: the ghost icon button at radius 4. */
const headerButton = 'rounded text-gray-2'

/** A 28px dialog button at 12/500. */
const dialogButton = [
  'flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 px-2.5 text-xs leading-3 font-medium select-none',
  focusStyles.ring
]

/**
 * Forevector: comments on the canvas in the measured reference's look (plans/figma-comments-spec.md
 * §2.1), in the compact panel's tokens (forevector/controls.css):
 *
 * - **Pin** (`pin`, `pinFace`): a 30px white circle, a 3px white ring around the author's 24px
 *   face, centred on the commented spot under a soft shadow, the same size at every zoom; unread
 *   it grows to 34px on the blue-3 ground; resolved, shown at 60%. A new comment's spot is a 6px
 *   white dot (`draftDot`).
 * - **Card** (`card`, `header*`, `messages`, `form`): 340 wide on the popup grey with its ring and
 *   shadow; a 32px header over the separator, its 24px buttons at radius 4, 2 apart, padded 6;
 *   messages padded 8, 8 apart; the reply form padded 0 8 8.
 * - **Composer** (`composer*`, `editor`, `send`): a row padded 8, 12 between the 24px face (4
 *   down) and a column, 8 between the editor and its buttons. The editor on the control fill at
 *   radius 4 inside a 1px separator edge, padded 8, 12/16, a 2px focus outline; Send a 24px
 *   control button at 12/12, weight 500; Attach image a 24px ghost icon before it.
 * - **Preview** (`preview*`): the card's surface with no header, padded 8, the first message and
 *   "N replies" 36 in at 12/16, weight 465, gray-4.
 * - **Frame mark** (`frameMark`): the frame an open comment is on, ringed in a 1px dotted blue.
 * - **Dialog** (`dialog*`): at least 320 wide, radius 20, padded 16, the popup's ring and shadow;
 *   the title 13/16 at 500, the text 4 under it at 12/20 in gray-3, the 28px buttons 20 under that,
 *   8 apart: a ghost one and the strong one.
 */
export default {
  slots: {
    pin: [
      'group/pin pointer-events-auto absolute flex size-[1.875rem] -translate-x-1/2 -translate-y-1/2 cursor-pointer touch-none items-center justify-center rounded-full border-0 bg-white p-0 shadow-[0.1875rem_0.3125rem_0.875rem_0_rgb(0_0_0/0.2)] outline-none select-none',
      'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus focus-visible:outline-solid',
      'data-[unread]:size-[2.125rem] data-[unread]:bg-accent-blue',
      'data-[resolved]:opacity-60 data-[dragging]:cursor-grabbing'
    ],
    pinFace:
      'flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full text-3xs leading-none font-semibold text-white select-none [&_svg]:size-3',
    draftDot:
      'pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0.1875rem_0.3125rem_0.875rem_0_rgb(0_0_0/0.2)]',

    card: 'flex max-h-[min(36rem,80vh)] w-[21.25rem] flex-col overflow-hidden p-0',
    cardBody: 'flex min-h-0 flex-1 flex-col',
    header: 'flex h-8 shrink-0 items-center gap-0.5 border-b border-separator px-1.5',
    headerLabel:
      'flex min-w-0 flex-1 items-center gap-1.5 ps-1.5 text-xs leading-4 font-medium text-gray-1 [&_svg]:size-3.5 [&_svg]:shrink-0',
    headerButton,
    headerIcon: 'size-3.5',
    closeIcon: 'size-2',
    resolvedIcon: 'size-3.5 text-accent-blue [&_circle]:fill-current [&_path]:stroke-popup',
    messages: 'flex min-h-0 flex-col gap-2 overflow-y-auto p-2',
    form: 'shrink-0 px-2 pb-2',

    composer: 'flex gap-3 p-2',
    composerFace: 'mt-1',
    composerColumn: 'flex min-w-0 flex-1 flex-col gap-2',
    editor:
      'block max-h-40 w-full min-w-0 resize-none rounded border border-separator bg-control p-2 text-xs leading-4 text-gray-1 outline-none placeholder:text-gray-3 focus:outline-2 focus:outline-solid focus:outline-focus',
    composerFoot: 'flex items-center justify-end gap-1',
    attach: headerButton,
    send: [
      'flex h-6 shrink-0 cursor-pointer items-center rounded-md border-0 bg-control px-2 text-xs leading-3 font-medium text-gray-1 shadow-(--fv-shadow-control) select-none active:bg-control-pressed disabled:cursor-not-allowed disabled:opacity-50',
      focusStyles.ring
    ],
    images: 'flex flex-wrap gap-1',
    image:
      'group/image relative size-10 shrink-0 overflow-hidden rounded-md border border-separator bg-control',
    imagePicture: 'size-full object-cover',
    imageRemove:
      'absolute top-0.5 inset-e-0.5 flex size-4 cursor-pointer items-center justify-center rounded-full border-0 bg-popup text-gray-2 opacity-0 shadow-sm group-focus-within/image:opacity-100 group-hover/image:opacity-100 hover:text-gray-1 [&_svg]:size-2.5',

    preview: [
      floatingSurface,
      'pointer-events-none absolute z-10 flex w-[21.25rem] flex-col gap-0.5 p-2'
    ],
    previewReplies: 'ms-9 px-2 pb-0.5 text-xs leading-4 font-caption text-gray-4',

    frameMark: 'pointer-events-none absolute border border-dotted border-accent-blue',

    // Above the comment card's popover (z-100), which stays open under the question.
    dialogOverlay: 'z-[110]',
    dialog:
      'z-[110] w-max min-w-80 max-w-[min(32rem,calc(100vw-2rem))] gap-0 rounded-[1.25rem] border-0 bg-popup p-4 text-gray-1 shadow-(--fv-shadow-menu)',
    dialogTitle: 'm-0 text-[0.8125rem] leading-4 font-medium text-gray-1',
    dialogText: 'm-0 mt-1 text-xs leading-5 text-gray-3',
    dialogActions: 'mt-5 flex items-center justify-end gap-2',
    dialogCancel: [
      dialogButton,
      'bg-transparent text-gray-1 hover:bg-ghost-hover active:bg-ghost-pressed'
    ],
    dialogConfirm: [
      dialogButton,
      'bg-button-strong text-on-button-strong active:bg-button-strong-pressed'
    ]
  }
} as const
