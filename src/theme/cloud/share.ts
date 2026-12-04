import { panelFieldBase } from '@open-pencil/theme'

/**
 * Forevector: a Cloud document's Share, in the measured Share popover's frame (panel-spec § 18a),
 * with the parts it shares with the live room's Share in `forevector/share-popover`. The invite
 * field is the large elevated field, 32 tall, radius 7.5, its icon in a 32px cell and its text 30
 * in, a role picker at its end once it holds an address, and Invite beside it. People are rows 32
 * tall at 12/16 with a 22px face 8 before the name, which alone gives way to a long one, the role
 * at the end in gray-2, as a ghost button for those whose role can change. The workspace's row has
 * its letter on a 22px tile.
 */
export default {
  slots: {
    invite: 'flex items-center gap-1.5',
    inviteField: [
      panelFieldBase,
      'relative flex h-8 min-w-0 flex-1 items-center gap-1 rounded-[0.46875rem] ps-[1.875rem] pe-1'
    ],
    inviteInput:
      'h-full min-w-0 flex-1 border-none bg-transparent p-0 text-xs leading-4 text-gray-1 outline-none placeholder:text-gray-3',
    list: 'mt-2 flex max-h-48 flex-col overflow-y-auto',
    row: 'flex h-8 shrink-0 items-center gap-2',
    face: 'flex size-[1.375rem] shrink-0 items-center justify-center text-gray-2 [&_svg]:size-[0.9375rem]',
    teamFace:
      'flex size-[1.375rem] shrink-0 items-center justify-center rounded-md bg-control text-xs font-medium text-gray-1 shadow-(--fv-shadow-control)',
    who: 'flex min-w-0 flex-1 items-center gap-1 text-xs leading-4',
    name: 'min-w-0 truncate text-gray-1',
    aside: 'shrink-0 text-gray-2',
    role: 'shrink-0 pe-2 text-xs leading-4 text-gray-2',
    roleTrigger:
      'flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2 text-xs leading-3 font-caption text-gray-2 outline-none hover:bg-ghost-hover hover:text-gray-1 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-solid data-[state=open]:bg-ghost-hover data-[state=open]:text-gray-1 [&_svg]:size-3',
    access: 'mt-2',
    menuCheck:
      'pointer-events-none absolute inset-y-0 inset-s-3 flex w-2.5 items-center justify-center [&_svg]:size-2.5'
  }
} as const
