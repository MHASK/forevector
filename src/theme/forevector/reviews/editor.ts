import { focusStyles } from '@open-pencil/theme'

import { floatingSurface } from '@/theme/overlay'

/** A review card's height cap: its head and reviewers come on top of a comment card's thread. */
export const REVIEW_CARD_HEIGHT = 'max-h-[min(36rem,80vh)]'

/** A 32px elevated field: the measured control fill and shadow, radius 7.5, focus in the outline. */
const field =
  'relative flex h-8 min-w-0 items-center rounded-[0.46875rem] bg-control ps-[1.875rem] pe-2 shadow-(--fv-shadow-control) focus-within:outline-2 focus-within:outline-solid focus-within:outline-ring'

/** A full-height 32px button at 12/12, weight 500, radius 6. */
const button = [
  'flex h-8 cursor-pointer items-center justify-center rounded-md border-0 px-2 text-xs leading-3 font-medium select-none disabled:cursor-not-allowed disabled:opacity-50',
  focusStyles.ring
]

/**
 * Forevector: reviews in the editor, as RD's artboards draw them (design-review/gen.py), in the
 * measured compact panel's tokens (forevector/controls.css):
 *
 * - **Request popover** (`request*`): 300 wide, padded 12, on the popup grey with the menu's ring
 *   and shadow. A title field and an "Add people or agents" field, each 32 tall with a 15px icon
 *   in a 32px cell at the start, the second with a 32px Add button 6 after it; reviewer rows 32
 *   tall, 8 between face, name and a 12px ×; a 56px note; the strong 32px Request review button
 *   12 below. 8 between the parts. The field's suggestions float under it as a menu does.
 * - **Review section** (`section*`): the frames row (12px frame icon, the title at 12/500) with the
 *   reopened line under it (12px gray-2, a file-diff icon, "See changes" in gray-1 underlined 2
 *   below), padded 10 by 12 over a hairline; the reviewer rows, 28 tall, padded 6 by 12, each a
 *   22px face, the name and where they stand (a 12px icon and gray-2 word); the messages and
 *   steps, 12 apart, padded 10 by 12, a step being a 12px icon in a 24px column and an 11px gray-2
 *   line; then the reply box and the two 32px decisions, 8 apart, padded 8 over a hairline.
 * - **Marks**: the eye on a review's pin, a 14px circle on the panel grey in the popup's ring at
 *   its top end corner, a 10px gray-2 eye inside; in the comments list, the same at 10px.
 * - **Outline**: a covered frame, ringed 2px in the accent the active pin is ringed in.
 */
export default {
  slots: {
    request: 'flex w-[18.75rem] flex-col p-3',
    field,
    fieldIcon:
      'pointer-events-none absolute top-0 inset-s-0 flex size-8 items-center justify-center text-control-icon [&_svg]:size-[0.9375rem]',
    fieldInput:
      'h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-xs leading-4 text-gray-1 outline-none placeholder:text-gray-3',
    addRow: 'relative mt-2 flex gap-1.5',
    addField: [field, 'flex-1'],
    addButton: [button, 'shrink-0 bg-control text-gray-1 shadow-(--fv-shadow-control)'],
    suggestions: [
      'absolute top-full inset-x-0 z-10 mt-1 max-h-48 overflow-y-auto py-1',
      floatingSurface
    ],
    suggestion:
      'flex h-7 cursor-pointer items-center gap-2 px-2 text-xs text-gray-1 select-none data-[highlighted]:bg-menu-highlight data-[highlighted]:text-on-menu-highlight',
    chosen: 'm-0 mt-2 flex list-none flex-col p-0 empty:hidden',
    chosenRow: 'flex h-8 items-center gap-2',
    remove:
      'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gray-2 hover:bg-ghost-hover [&_svg]:size-3',
    note: 'mt-2 block h-14 w-full resize-none rounded-[0.46875rem] border-0 bg-control px-2.5 py-2 text-xs leading-4 text-gray-1 shadow-(--fv-shadow-control) outline-none placeholder:text-gray-3 focus:outline-2 focus:outline-solid focus:outline-ring',
    submit: [button, 'mt-3 w-full bg-button-strong text-on-button-strong'],

    name: 'flex min-w-0 flex-1 items-center gap-1 text-xs text-gray-1',
    nameText: 'min-w-0 truncate',
    owner: 'shrink-0 text-gray-2',
    you: 'shrink-0 text-gray-2',
    author: 'flex min-w-0 items-center gap-1',
    authorName: 'min-w-0 truncate',
    authorOwner: 'shrink-0 font-normal text-gray-2',

    card: 'flex min-h-0 flex-col',
    section: 'flex min-h-0 flex-1 flex-col',
    head: 'flex flex-col gap-1.5 border-b border-separator px-3 py-2.5',
    frames: 'flex min-w-0 items-center gap-1.5 text-xs font-medium text-gray-1',
    framesIcon: 'size-3 shrink-0 text-gray-2',
    reopened: 'flex items-start gap-1.5 text-xs text-gray-2',
    reopenedIcon: 'mt-0.5 size-3 shrink-0',
    reopenedText: 'm-0 min-w-0',
    seeChanges: [
      'cursor-pointer border-0 bg-transparent p-0 text-xs font-medium whitespace-nowrap text-gray-1 underline underline-offset-2',
      focusStyles.ring
    ],
    reviewers: 'm-0 flex list-none flex-col border-b border-separator px-3 py-1.5',
    reviewer: 'flex h-7 items-center gap-2',
    status: 'flex shrink-0 items-center gap-1 text-xs text-gray-2 [&_svg]:size-3',
    thread: 'flex min-h-0 grow flex-col gap-3 overflow-y-auto px-3 py-2.5',
    event: 'flex items-center gap-3 ps-2 text-2xs text-gray-2',
    eventIcon: 'flex w-6 shrink-0 justify-center [&_svg]:size-3',
    footer: 'flex flex-col gap-2 border-t border-separator p-2',
    decisions: 'flex gap-2',
    askForChanges: [button, 'flex-1 bg-control text-gray-1 shadow-(--fv-shadow-control)'],
    approve: [button, 'flex-1 bg-button-strong text-on-button-strong'],

    // The eye on a review's 30px pin, at its top end corner: 14px on the panel grey in the popup's
    // 1px ring, a 10px eye in gray-2 (comment-mode parity, forevector/comments/canvas.ts).
    pinMark:
      'pointer-events-none absolute -top-1 -inset-e-1 flex size-3.5 items-center justify-center rounded-full bg-popup text-gray-2 ring-1 ring-popup-outline [&_svg]:size-2.5',
    // The eye on a review row's 16px face, at its top end corner: the pin's mark at 10px.
    listMark:
      'pointer-events-none absolute -top-1 -inset-e-1 flex size-2.5 items-center justify-center rounded-full bg-chrome text-gray-2 ring-1 ring-popup-outline group-hover/item:bg-chrome-hl-1 group-data-[active]/item:bg-chrome-hl-2 [&_svg]:size-[0.4375rem]',
    outline: 'pointer-events-none absolute ring-2 ring-accent'
  }
} as const
