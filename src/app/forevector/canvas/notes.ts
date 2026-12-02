/**
 * Notes on the canvas: a section title above a row of artboards, or a sticky note. Each is text
 * that the Properties panel styles as Figma styles a text layer (font, weight, size, line height,
 * letter spacing, alignment, fill and opacity), kept in the manifest beside the note. A style
 * left unset keeps the note kind's default.
 */
import type { CSSProperties } from 'vue'

import type { NoteSpec } from './project'
import { fontStack } from './props'
import { markManifestChanged, NOTE_TITLE_SIZE, project, selectedNote } from './state'

export const TITLE = 'title1'
export const STICKY = 'sticky'
export const SECTION = 'section'
export const SLICE = 'slice'

/** What a note of each kind looks like before it is styled. */
export const NOTE_DEFAULTS = {
  [TITLE]: { size: NOTE_TITLE_SIZE, weight: '500', color: '#FFFFFFD9', lineHeight: '1.2' },
  [STICKY]: { size: 22, weight: '400', color: '#FCE38A', lineHeight: '1.375', width: 240 }
} as const

/** The family a note shows in the panel when none is set: the editor's own. */
export const DEFAULT_FAMILY = 'Inter'

export function isTitle(note: NoteSpec): boolean {
  return note.kind === TITLE
}

/** A section or a slice: a named box on the canvas rather than text. */
export function isRegion(note: NoteSpec): boolean {
  return note.kind === SECTION || note.kind === SLICE
}

/** Figma's section fill on a dark canvas, and its name's color. */
export const SECTION_FILL = '#2C2C2C'

export function noteDefaults(note: NoteSpec) {
  return isTitle(note) ? NOTE_DEFAULTS[TITLE] : NOTE_DEFAULTS[STICKY]
}

/** How each kind of note is drawn: a title, a sticky note's paper, a section, a slice. */
export function noteClass(note: NoteSpec): string {
  if (note.kind === TITLE) return 'absolute font-medium text-white/85 outline-none'
  if (note.kind === SECTION)
    return 'absolute rounded-[0.125rem] border border-white/10 px-3 py-2 text-[1rem] leading-6 text-white/80 outline-none'
  if (note.kind === SLICE)
    return 'absolute border border-dashed border-white/25 px-1 text-[0.75rem] leading-5 text-white/45 outline-none'
  return 'absolute min-h-40 rounded-[0.25rem] bg-[#fce38a] p-5 text-[1.375rem] leading-snug whitespace-pre-wrap text-[#1f1f1f] shadow-[0_2px_6px_rgba(0,0,0,0.3)] outline-none'
}

/** A section's or a slice's box; a section has its fill, a slice only an outline. */
function regionStyle(note: NoteSpec): CSSProperties {
  return {
    left: `${note.x}px`,
    top: `${note.y}px`,
    width: `${note.w ?? 0}px`,
    height: `${note.h ?? 0}px`,
    background: note.kind === SECTION ? (note.color ?? SECTION_FILL) : undefined,
    opacity: note.opacity
  }
}

/** The note's place, size and text style, as the canvas draws it. */
export function noteStyle(note: NoteSpec): CSSProperties {
  if (isRegion(note)) return regionStyle(note)
  const defaults = noteDefaults(note)
  const text: CSSProperties = {
    left: `${note.x}px`,
    top: `${note.y}px`,
    fontSize: `${note.size ?? defaults.size}px`,
    fontWeight: note.weight ?? defaults.weight,
    fontFamily: note.family ? fontStack(note.family) : undefined,
    lineHeight: note.lineHeight ?? defaults.lineHeight,
    letterSpacing: note.letterSpacing,
    textAlign: note.align as CSSProperties['textAlign'],
    opacity: note.opacity
  }
  if (isTitle(note)) {
    return {
      ...text,
      color: note.color ?? defaults.color,
      width: note.textWidth === undefined ? undefined : `${note.textWidth}px`,
      maxWidth: note.textWidth === undefined ? `${note.maxW ?? 2400}px` : undefined,
      whiteSpace: note.textWidth === undefined ? 'nowrap' : 'pre-wrap'
    }
  }
  return {
    ...text,
    width: `${note.w ?? NOTE_DEFAULTS[STICKY].width}px`,
    background: note.color ?? defaults.color
  }
}

/** The note's styles, each one optional. */
export const STYLE_KEYS = [
  'w',
  'textWidth',
  'color',
  'family',
  'weight',
  'size',
  'lineHeight',
  'letterSpacing',
  'align',
  'opacity'
] as const
export type NoteStyleKey = (typeof STYLE_KEYS)[number]

/** Changes the selected note and saves the manifest. */
export function editNote(change: (note: NoteSpec) => void): void {
  const id = selectedNote.value
  const note = id ? project.value?.manifest.notes[id] : null
  if (!note) return
  change(note)
  markManifestChanged()
}

/**
 * Turns the selected note into the other kind: a title into a sticky note, or back. Its text and
 * place stay; its styles go, since a title's sizes and fill don't suit a sticky note.
 */
export function turnNote(): void {
  editNote((note) => {
    note.kind = isTitle(note) ? STICKY : TITLE
    // Unset styles are left out when the manifest is written.
    for (const key of STYLE_KEYS) note[key] = undefined
  })
}
