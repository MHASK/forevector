import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: a project's Activity on its Home page, in the measured compact panel's type and
 * greys (tokens in forevector/controls.css) laid out as Home's rows (`work/list.ts`):
 * - `list`: the days, 16 apart.
 * - `day`: a day's heading, a 32px row: 12px at weight 500 in gray-2, 16 in, over Home's hairline.
 * - `row`: one entry, which opens its file: 32 tall, 16 in, 12 between its parts, 12px; under the
 *   pointer the ghost wash. No line between rows.
 * - `face`: who did it, as a Home row's owner: a 16px circle on their member ground with 7px
 *   letters, or their picture (`faceImage`). An agent's row starts with the logo of the AI
 *   system it is in gray-1 (`agentLogo`), 14px in the face's 16. `noFace` keeps its place on
 *   this person's own rows, so the words line up.
 * - `text`: "Name did what where", cut short at the end: the person (`name`, weight 500) and the
 *   place (`where`) in gray-1, what they did in gray-2, each 4 after the one before.
 * - `file`: the file it happened in, gray-2, as Home's Location column; `time`: when, gray-3, in
 *   even figures at the row's end.
 * - `empty`: one line, gray-3.
 */
export default {
  slots: {
    list: 'flex flex-col gap-4',
    day: 'm-0 flex h-8 items-center border-b border-border ps-4 text-xs font-medium text-gray-2',
    items: 'm-0 flex list-none flex-col p-0',
    row: [
      'flex h-8 w-full min-w-0 cursor-pointer items-center gap-3 border-0 bg-transparent px-4 text-start text-xs text-gray-2 hover:bg-ghost-hover',
      focusStyles.ringInset
    ],
    face: 'inline-flex size-4 min-w-4 shrink-0 items-center justify-center overflow-hidden rounded-full text-[0.4375rem] text-member-fg',
    faceImage: 'size-full rounded-full object-cover',
    agentLogo: 'size-4 shrink-0 p-px text-gray-1',
    noFace: 'size-4 shrink-0',
    text: 'min-w-0 flex-1 truncate',
    name: 'font-medium text-gray-1',
    did: 'ms-1 text-gray-2',
    where: 'ms-1 text-gray-1',
    file: 'hidden w-[13.4375rem] shrink-0 truncate text-gray-2 sm:block',
    time: 'w-16 shrink-0 text-end text-gray-3 tabular-nums',
    empty: 'm-0 flex h-8 items-center ps-4 text-xs text-gray-3'
  },
  variants: {
    // A face's ground by its member, as Home's rows (`work/list.ts`).
    color: {
      1: { face: 'bg-member-1' },
      2: { face: 'bg-member-2' },
      3: { face: 'bg-member-3' },
      4: { face: 'bg-member-4' },
      5: { face: 'bg-member-5' },
      6: { face: 'bg-member-6' }
    }
  }
}
