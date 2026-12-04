import { focusStyles } from '@open-pencil/theme'

/** The system's emoji faces, so reactions draw as the device does and no picture set ships. */
const emojiFont = "[font-family:'Apple_Color_Emoji','Segoe_UI_Emoji','Noto_Color_Emoji',sans-serif]"

/** A 24px text button at 12/12, weight 500, radius 6. */
const textButton = [
  'flex h-6 cursor-pointer items-center justify-center rounded-md border-0 px-2 text-xs leading-3 font-medium select-none disabled:cursor-not-allowed disabled:opacity-50',
  focusStyles.ring
]

/**
 * Forevector: one message of a comment thread, as Paper draws it (plans/figma-comments-spec.md
 * § 2.1), in the measured panel tokens (forevector/controls.css):
 *
 * - **Message** (`message`…`text`): radius 6, padded 8, the 24px face 12 from a column whose parts
 *   are 4 apart; the name 12/16 at weight 465 in gray-2, cut short, the time 12/16 465 gray-4 at
 *   the end; the text 13/20 in gray-1, its line breaks kept and no paragraph margins.
 * - **Hover buttons** (`actions`): Add reaction and Message actions, 24 square, radius 4, on the
 *   panel's ground with 14px icons, at the end, 18 below the column's top so they sit on the
 *   first line of text as Paper's captures show; shown under the pointer, for keyboard focus, and
 *   while their menu or picker is open.
 * - **Menu** (`menu*`): the measured menu with Paper's 12 a side; Delete is not red.
 * - **Edit** (`edit*`): the field on the control fill, radius 4, padded 8, a hairline edge and the
 *   2px focus outline, 12/16; Cancel (ghost, gray-2) and Save (control) under it at the end.
 * - **Reactions** (`reaction*`): 24-tall pills padded 0 7, 4 between emoji (13/16) and count
 *   (12/16, 465), 4 apart, on the ghost wash with a hairline edge; your own on blue-3 at 15% with
 *   a blue-3 edge and a blue-4 count. Then a 30×24 pill with a 14px smile-plus to add one.
 * - **Picker** (`picker*`): 300×320 on the popup, a 30px search field padded 8, section titles
 *   10/16 465 gray-4, 36px cells with 24px emoji, and the skin tone at the foot.
 */
export default {
  slots: {
    message: 'group/message relative flex items-start gap-3 rounded-md p-2',
    column: 'flex min-w-0 flex-1 flex-col gap-1',
    head: 'flex h-4 min-w-0 items-center gap-2 text-xs leading-4 font-caption',
    author: 'min-w-0 flex-1 truncate text-gray-2',
    time: 'shrink-0 text-gray-4',
    text: 'min-w-0 [&_.markdown-content]:text-[0.8125rem]! [&_.markdown-content]:leading-5! [&_.markdown-content]:font-normal [&_.markdown-content]:text-gray-1! [&_:where(ul,ol)]:my-0! [&_p]:my-0! [&_p+p]:mt-5!',
    actions:
      'absolute top-[1.625rem] inset-e-2 flex rounded-sm bg-popup opacity-0 transition-opacity duration-100 group-hover/message:opacity-100 group-has-[:focus-visible]/message:opacity-100 data-[open]:opacity-100 motion-reduce:transition-none',
    actionButton:
      'size-6 rounded-sm text-gray-4 hover:text-gray-1 aria-expanded:text-gray-1 [&_svg]:size-3.5',
    // Above the card they open from (a popover, z 100), not under it as a menu's own z 50 is.
    menuContent: 'z-[110] min-w-0',
    menuItem: 'justify-start ps-3 pe-3',

    edit: 'flex min-w-0 flex-1 flex-col gap-1',
    editInput:
      'block max-h-40 w-full resize-none rounded-sm border border-separator bg-control p-2 text-xs leading-4 text-gray-1 outline-hidden placeholder:text-gray-3 focus:outline-2 focus:-outline-offset-1 focus:outline-solid focus:outline-focus',
    editActions: 'flex justify-end gap-1',
    cancel: [
      textButton,
      'min-w-14 bg-transparent text-gray-2 hover:bg-ghost-hover hover:text-gray-1'
    ],
    save: [textButton, 'min-w-11 bg-control text-gray-1 shadow-(--fv-shadow-control)'],

    reactions: 'm-0 flex list-none flex-wrap items-center gap-1 p-0',
    reaction: [
      'inline-flex h-6 items-center gap-1 rounded-full border border-separator bg-ghost-hover px-[0.4375rem] select-none data-[interactive]:cursor-pointer data-[interactive]:hover:bg-ghost-pressed',
      'data-[mine]:border-accent-blue data-[mine]:bg-accent-blue/15 data-[mine]:hover:bg-accent-blue/25',
      focusStyles.ring
    ],
    reactionEmoji: [emojiFont, 'text-[0.8125rem] leading-4'],
    // Paper's blue-4 counts a reaction of your own.
    reactionCount:
      'text-xs leading-4 font-caption text-gray-2 tabular-nums in-data-[mine]:text-[oklch(0.635_0.15_258)]',
    addReaction: [
      'inline-flex h-6 w-[1.875rem] cursor-pointer items-center justify-center rounded-full border border-separator bg-ghost-hover text-gray-2 hover:bg-ghost-pressed hover:text-gray-1 aria-expanded:text-gray-1 [&_svg]:size-3.5',
      focusStyles.ring
    ],

    picker: 'z-[110] flex h-80 w-[18.75rem] flex-col overflow-hidden p-0',
    pickerSearch: 'shrink-0 p-2',
    pickerField:
      'block h-[1.875rem] w-full rounded-sm border-0 bg-control px-2 py-1.5 text-xs leading-4 text-gray-1 outline-hidden placeholder:text-gray-3 focus:outline-2 focus:outline-solid focus:outline-focus',
    pickerScroll: 'min-h-0 flex-1 overflow-y-auto px-1.5 pb-1',
    pickerLabel: 'px-0.5 pt-1.5 pb-0.5 text-3xs leading-4 font-caption text-gray-4',
    pickerGrid: 'grid grid-cols-8',
    pickerCell: [
      emojiFont,
      'flex size-9 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0 text-2xl leading-none hover:bg-ghost-hover data-[first]:bg-ghost-hover',
      focusStyles.ringInset
    ],
    pickerEmpty: 'px-2 py-6 text-center text-xs text-gray-4',
    pickerFoot: 'flex h-9 shrink-0 items-center justify-end gap-1 px-2',
    toneButton: [
      'flex h-6 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-1.5 text-xs leading-4 font-caption text-gray-2 hover:bg-ghost-hover hover:text-gray-1',
      focusStyles.ring
    ],
    toneEmoji: [emojiFont, 'text-base leading-none'],
    tones: 'm-0 flex list-none items-center gap-0.5 p-0',
    tone: [
      emojiFont,
      'flex size-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0 text-base leading-none hover:bg-ghost-hover aria-pressed:bg-ghost-pressed',
      focusStyles.ring
    ]
  }
} as const
