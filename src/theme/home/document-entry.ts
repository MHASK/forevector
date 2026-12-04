import { focusStyles } from '@open-pencil/theme'

// Forevector: a file as the measured reference's dashboard card (paper-capture/panel-spec.md § 20),
// exactly, with only Tomadora's own features added in its structure: on the card colour with radius
// 10 in a 1px inset outline, padded 4; its name and the line under it first, padded 6 8 8, each
// 12px on 18px leading, the name in gray-1 and the line in gray-3; then a 16:9 picture with radius
// 4 on the thumbnail colour, covering it. The owner's face, 22px and round, ends the name's 22px
// row; a starred file shows a star right after its name, as the reference marks its scratchpad.
// No lift under the pointer; open on its menu or focused from the keyboard, it takes the 2px focus
// outline over the selected tint. A list keeps Aura's Home row (`.ui-home-row`,
// workflow-patterns.css:453-494): 44 tall, 12 between its parts, 14px in the muted text, its other
// columns 12px. The kind's mark keeps the colour of its kind.
export default {
  slots: {
    root: 'group relative min-w-0',
    // The context menu's trigger: it fills the root, so a right-click anywhere on the entry opens it.
    surface: '',
    trigger: ['min-w-0 w-full text-start disabled:opacity-50', focusStyles.ring],
    preview: 'flex items-center justify-center overflow-hidden',
    image: 'size-full object-contain',
    fallback: 'size-8 text-muted/40',
    icon: 'size-4 shrink-0 text-primary',
    kind: 'size-4 shrink-0',
    body: 'min-w-0 flex-1',
    title: 'flex min-w-0 items-center gap-2.5',
    name: 'block min-w-0 truncate text-sm leading-5',
    status: 'flex shrink-0 items-center gap-1 text-muted',
    metadata: 'block truncate text-xs leading-4 text-muted',
    trailingMetadata: 'hidden shrink-0 text-xs',
    // Forevector: where the file is, the list's last column.
    location: 'hidden',
    // Forevector: a mark centred on the picture's place, as a canvas project's.
    cover: 'size-6 text-muted',
    actions: 'flex shrink-0 items-center gap-1',
    // Forevector: the star after a starred file's name, as the reference's mark after a name.
    star: 'size-3.5 shrink-0 text-gray-1 *:fill-current',
    // Forevector: the field Rename puts over the name, placed and set in its type by the entry.
    renameInput:
      'absolute z-10 min-w-0 rounded-sm bg-file-card px-1 text-gray-1 outline-1 -outline-offset-1 outline-focus',
    // Forevector: the owner's face at the end of the name's row: their picture, or initials on
    // their colour.
    owner:
      'pointer-events-none absolute top-2.5 inset-e-3 flex size-5.5 items-center justify-center overflow-hidden rounded-full text-[0.625rem] font-medium text-white',
    // Over an icon button: shown on hover, focus, and while open; always on touch screens.
    menuTrigger:
      'shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100'
  },
  variants: {
    // Forevector: whether a card shows its owner's face, which the name stops short of.
    face: {
      true: {},
      false: {}
    },
    kind: {
      design: { kind: 'text-primary' },
      board: { kind: 'text-board', icon: 'text-board' },
      slides: { kind: 'text-slides', icon: 'text-slides' },
      // Forevector: canvas projects.
      canvas: { kind: 'text-primary' }
    },
    // Forevector: a project as the reference's folder card, a 48px row in the files' grid.
    shape: {
      file: {},
      folder: {}
    },
    view: {
      grid: {
        surface: [
          'relative overflow-hidden rounded-(--fv-radius-file-card) bg-file-card outline -outline-offset-1 outline-file-card-outline',
          'data-[state=open]:bg-thumbnail-selected data-[state=open]:outline-2 data-[state=open]:outline-focus',
          'has-data-[state=open]:bg-thumbnail-selected has-data-[state=open]:outline-2 has-data-[state=open]:outline-focus',
          'has-[[data-slot=trigger]:focus-visible]:bg-thumbnail-selected has-[[data-slot=trigger]:focus-visible]:outline-2 has-[[data-slot=trigger]:focus-visible]:outline-focus'
        ],
        trigger: 'flex flex-col p-1 focus-visible:outline-none',
        preview: 'order-last aspect-video w-full rounded-(--fv-radius-thumbnail) bg-thumbnail',
        image: 'object-cover',
        // The reference's empty picture is its ground alone.
        fallback: 'hidden',
        cover: 'size-6 text-gray-4',
        body: 'flex flex-col items-start px-2 pt-1.5 pb-2',
        title: 'min-h-5.5 w-full gap-1.5',
        kind: 'size-3.5',
        name: 'text-xs leading-4.5 text-gray-1',
        status: 'text-gray-3',
        metadata: 'w-full text-xs leading-4.5 text-gray-3'
      },
      list: {
        surface: 'flex h-11 items-center border-b border-border text-sm text-muted hover:bg-hover',
        trigger: 'flex h-full flex-1 items-center gap-3 ps-4',
        metadata: 'sm:hidden',
        trailingMetadata: 'w-[16.5rem] truncate sm:block',
        location: 'w-[13.4375rem] shrink-0 truncate text-xs md:block',
        menuTrigger: 'me-2'
      }
    }
  },
  compoundVariants: [
    // A design is what a file is unless marked, so a card names it without a mark, as the
    // reference's cards do; boards, decks and canvas projects keep theirs.
    { view: 'grid' as const, kind: 'design' as const, class: { kind: 'hidden' } },
    // The name stops short of the face, 8 before it, as the reference's row spaces them.
    { view: 'grid' as const, face: true, class: { title: 'pe-7.5' } },
    {
      view: 'grid' as const,
      shape: 'folder' as const,
      class: {
        trigger: 'h-12 flex-row items-center gap-3 px-3 py-0',
        preview: 'hidden',
        body: 'min-w-0 flex-1 p-0',
        title: 'min-h-0',
        // The reference's folder card names the project and nothing more.
        metadata: 'hidden',
        kind: 'size-4 text-gray-2'
      }
    }
  ],
  defaultVariants: { view: 'grid' as const, face: false, shape: 'file' as const }
}

/**
 * Forevector: a card's menu as the reference's (§ 20): as wide as its longest item, padded 4 above
 * and below; rows 24 tall at 12px, padded 3.5 12 4.5, with no icons; under the pointer an inset
 * blue pill, 4 from each side with radius 7.5, behind white text; an item it lacks greyed to gray-3;
 * groups part with a line inset 12 from the start and 8 from the end. Overrides of the app's menu.
 */
export const documentMenu = {
  content: 'min-w-29',
  item: 'relative isolate justify-start ps-3 pe-3 data-[highlighted]:bg-transparent before:absolute before:inset-y-0 before:inset-x-1 before:-z-10 before:rounded-[0.46875rem] data-[highlighted]:before:bg-menu-highlight data-[disabled]:opacity-100 data-[disabled]:text-gray-3',
  separator: 'ms-3 me-2'
}
