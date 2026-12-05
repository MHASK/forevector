/**
 * A canvas project: HTML artboards placed on one infinite canvas, kept as `canvas.json` beside one
 * `.dc.html` file per artboard, the format AI design canvases write. Forevector opens such a
 * folder as it is and writes the artboards back to the same files, so a project moves between
 * tools, and a coding agent that edits the files shows up on the canvas.
 *
 * A `.dc.html` artboard wraps its markup in `<x-dc>`: `<helmet>` holds what belongs in the head
 * (styles, fonts), the rest is the artboard's body, and a `<script type="text/x-dc">` after it
 * carries the artboard's logic and preview size. Plain `.html` files work too.
 */
import { omit } from 'es-toolkit'
import * as v from 'valibot'

import type { CommentThread } from '@onnich/scene-graph'

import {
  canWrite,
  connectBridge,
  fileTimes,
  listJSON,
  readFile,
  writeFile,
  type ProjectSource
} from './files'
import { nativeManifestFolder } from './native'
import { boardSchema, noteSchema } from './schema'

export interface BoardSpec {
  x: number
  y: number
  w: number
  h: number
  title?: string
  is_interactive?: boolean
  /** The component this artboard shows one state of, as a Storybook story: `Button` + `hover`. */
  component?: string
  state?: string
}

export interface NoteSpec {
  /**
   * `title1` is a section title above a row of artboards; `section` a named region holding
   * artboards, as Figma's sections; `slice` a region to export; anything else is a sticky note.
   */
  kind?: string
  text: string
  x: number
  y: number
  /** A sticky note's width, 240px without it. A title's comes from Claude Design and is unused. */
  w?: number
  /** A title's fixed width, which wraps its words; without it a title is as wide as they are. */
  textWidth?: number
  /** A section's or a slice's height; other notes are as tall as their text. */
  h?: number
  maxW?: number
  /** The note's fill: a sticky note's paper, a title's text. */
  color?: string
  /** Its text, styled as Figma styles a text layer. Each one unset keeps the note's default. */
  family?: string
  weight?: string
  size?: number
  lineHeight?: string
  letterSpacing?: string
  align?: string
  /** 0 to 1. */
  opacity?: number
}

/** A page of the canvas. Forevector's own shape: the manifest lists which artboards it holds. */
export interface PageSpec {
  id: string
  title: string
  boards: string[]
  notes: string[]
}

export interface CanvasManifest {
  v?: number
  title?: string
  boards: Record<string, BoardSpec>
  notes: Record<string, NoteSpec>
  order?: string[]
  pages?: PageSpec[]
  /** Comment threads, as Onnich keeps them: each on its page, at a point of the canvas. */
  comments?: CommentThread[]
  launch?: { view?: string }
  [key: string]: unknown
}

export interface BoardFile {
  name: string
  /** The file as last read or written. */
  source: string
  dirty: boolean
  /** When the file on disk last changed, to notice edits made outside the editor. */
  modified?: number
}

export type { ProjectSource }

export interface CanvasProject {
  manifest: CanvasManifest
  files: Map<string, BoardFile>
  source: ProjectSource
  manifestDirty: boolean
}

const MANIFEST = 'canvas.json'
const BLANK_BOARD = (title: string, width: number, height: number) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeText(title)}</title>
</head>
<body>
<x-dc>
<helmet>
<style>
body{margin:0;background:#fff}
.app{font-family:system-ui,sans-serif;color:#0A1220}
</style>
</helmet>
<div class="app" style="width: ${width}px; height: ${height}px; box-sizing: border-box; display: flex; flex-direction: column; background: #FFFFFF"></div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${width},"height":${height}}}'>
class Component extends DCLogic {
  renderVals() {
    return {};
  }
}
</script>
</body>
</html>
`

/**
 * An artboard holding one shape drawn on the empty canvas, as Figma keeps a shape at the top of
 * a page: no background of its own, so only the shape shows.
 */
const SHAPE_BOARD = (
  title: string,
  width: number,
  height: number,
  shape: string
) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeText(title)}</title>
</head>
<body>
<x-dc>
<helmet>
<style>
html,body{margin:0;background:transparent}
</style>
</helmet>
${shape}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${width},"height":${height}}}'>
class Component extends DCLogic {
  renderVals() {
    return {};
  }
}
</script>
</body>
</html>
`

function escapeText(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function emptyManifest(title: string): CanvasManifest {
  return { v: 3, title, boards: {}, notes: {}, order: [], pages: [], launch: { view: 'canvas' } }
}

export function newProject(title = 'Untitled canvas'): CanvasProject {
  return {
    manifest: emptyManifest(title),
    files: new Map(),
    source: { kind: 'memory' },
    manifestDirty: false
  }
}

const pageSchema = v.object({
  id: v.string(),
  title: v.string(),
  boards: v.array(v.string()),
  notes: v.array(v.string())
})
/** Tolerant where the format leaves room: a page list in another shape reads as none. */
const manifestSchema = v.looseObject({
  v: v.optional(v.number()),
  title: v.optional(v.string()),
  boards: v.optional(v.record(v.string(), boardSchema), {}),
  notes: v.optional(v.record(v.string(), noteSchema), {}),
  order: v.optional(v.array(v.string())),
  pages: v.optional(v.fallback(v.array(pageSchema), []), []),
  launch: v.optional(v.looseObject({ view: v.optional(v.string()) }))
})

function parseManifest(text: string): CanvasManifest {
  const result = v.safeParse(v.pipe(v.string(), v.parseJson(), manifestSchema), text)
  if (!result.success) {
    throw new Error(`${MANIFEST} is not a canvas manifest: ${v.summarize(result.issues)}`)
  }
  const data = result.output
  return { ...data, order: data.order ?? Object.keys(data.boards) }
}

/** The folder that holds `canvas.json`: the one picked, or its `project` folder. */
async function manifestFolder(
  root: FileSystemDirectoryHandle
): Promise<FileSystemDirectoryHandle | null> {
  for (const candidate of [root, await root.getDirectoryHandle('project').catch(() => null)]) {
    if (!candidate) continue
    const found = await candidate.getFileHandle(MANIFEST).catch(() => null)
    if (found) return candidate
  }
  return null
}

export async function openDirectoryProject(
  root: FileSystemDirectoryHandle
): Promise<CanvasProject> {
  const folder = await manifestFolder(root)
  if (!folder) throw new Error('This folder has no canvas.json.')
  const manifestFile = await (await folder.getFileHandle(MANIFEST)).getFile()
  const manifest = parseManifest(await manifestFile.text())
  const files = new Map<string, BoardFile>()
  await Promise.all(
    Object.keys(manifest.boards).map(async (name) => {
      const file = await (await folder.getFileHandle(name).catch(() => null))?.getFile()
      if (!file) return
      files.set(name, {
        name,
        source: await file.text(),
        dirty: false,
        modified: file.lastModified
      })
    })
  )
  return { manifest, files, source: { kind: 'directory', root, folder }, manifestDirty: false }
}

/**
 * A project served from an address. Served by the local bridge, it saves back there and shows
 * what agents change, as an open folder does.
 */
export async function openURLProject(base: string): Promise<CanvasProject> {
  const folder = new URL(base.endsWith('/') ? base : `${base}/`, location.href).href
  const bridge = await connectBridge(folder)
  const source: ProjectSource = { kind: 'url', base: folder, ...(bridge ? { bridge } : {}) }
  return loadProject(source, `No canvas.json at ${folder}`)
}

/** Reads a project's manifest and artboards from wherever its source says. */
async function loadProject(source: ProjectSource, missing: string): Promise<CanvasProject> {
  const text = await readFile(source, MANIFEST)
  if (text === null) throw new Error(missing)
  const manifest = parseManifest(text)
  const names = Object.keys(manifest.boards)
  const times = await fileTimes(source, names)
  const files = new Map<string, BoardFile>()
  await Promise.all(
    names.map(async (name) => {
      const board = await readFile(source, name).catch(() => null)
      if (board !== null) {
        files.set(name, { name, source: board, dirty: false, modified: times.get(name) })
      }
    })
  )
  return { manifest, files, source, manifestDirty: false }
}

/** A project in a folder on this computer, in the desktop app; it saves there as it changes. */
export async function openNativeProject(root: string): Promise<CanvasProject> {
  const folder = await nativeManifestFolder(root)
  if (!folder) throw new Error('This folder has no canvas.json.')
  return loadProject({ kind: 'native', folder }, 'This folder has no canvas.json.')
}

/** Moves a project into a folder on this computer, as Save As does, in the desktop app. */
export async function saveProjectToNative(project: CanvasProject, folder: string): Promise<void> {
  project.source = { kind: 'native', folder }
  for (const file of project.files.values()) file.dirty = true
  project.manifestDirty = true
  await saveProject(project)
}

/** The address relative links in an artboard resolve against, where the project has one. */
export function projectBaseURL(project: CanvasProject): string | null {
  return project.source.kind === 'url' ? project.source.base : null
}

/** An artboard's file split into its parts; plain HTML has no `<x-dc>` and keeps its own head. */
interface BoardParts {
  doc: Document
  root: Element
  head: string
  body: string
}

function boardParts(source: string): BoardParts {
  const doc = new DOMParser().parseFromString(source, 'text/html')
  const root = doc.querySelector('x-dc')
  if (!root) return { doc, root: doc.body, head: doc.head.innerHTML, body: doc.body.innerHTML }
  const helmet = root.querySelector(':scope > helmet')
  let body = ''
  for (const node of root.childNodes) {
    if (node === helmet) continue
    body += node.nodeType === Node.ELEMENT_NODE ? (node as Element).outerHTML : node.textContent
  }
  return { doc, root, head: helmet?.innerHTML ?? '', body }
}

/**
 * Attributes the editor sets while someone works on an artboard, which never reach the file.
 */
export const EDITOR_ATTRIBUTES = ['contenteditable', 'spellcheck', 'data-fv-editing']

/** The document an artboard's frame shows: its head and body, without its logic. */
export function boardDocument(source: string, base: string | null): string {
  const { head, body } = boardParts(source)
  const baseTag = base ? `<base href="${base}">` : ''
  // Scripts stay out: the frame is sandboxed without them, and the editor needs the page still.
  return `<!doctype html><html><head><meta charset="utf-8">${baseTag}${head}<style data-fv-editor>html,body{overflow:hidden}[data-fv-editing]{outline:none;cursor:text}</style></head><body>${body}</body></html>`
}

/** The artboard's file with the body the editor shows in place of the one it had. */
export function writeBoardBody(source: string, body: HTMLElement): string {
  const clone = body.cloneNode(true) as HTMLElement
  for (const attribute of EDITOR_ATTRIBUTES) {
    for (const element of clone.querySelectorAll(`[${attribute}]`))
      element.removeAttribute(attribute)
  }
  for (const editorStyle of clone.querySelectorAll('[data-fv-editor]')) editorStyle.remove()
  const parts = boardParts(source)
  if (parts.root === parts.doc.body) {
    parts.doc.body.innerHTML = clone.innerHTML
  } else {
    const helmet = parts.root.querySelector(':scope > helmet')
    parts.root.innerHTML = `\n${helmet?.outerHTML ?? ''}\n${clone.innerHTML.trim()}\n`
  }
  // The newline that ends the file reads back as text at the end of the body: dropping trailing
  // blank text keeps writing a file twice from the same page the same.
  for (let last = parts.doc.body.lastChild; last; last = parts.doc.body.lastChild) {
    if (last.nodeType !== Node.TEXT_NODE || last.textContent?.trim()) break
    last.remove()
  }
  return `<!doctype html>\n${parts.doc.documentElement.outerHTML}\n`
}

/** A file name for a new artboard that the project does not use yet. */
export function freeBoardName(project: CanvasProject, base: string): string {
  const stem = base.replaceAll(/[^A-Za-z0-9]+/g, '') || 'Artboard'
  let name = `${stem}.dc.html`
  const boards: Partial<Record<string, BoardSpec>> = project.manifest.boards
  for (let n = 2; project.files.has(name) || boards[name]; n++) {
    name = `${stem}${n}.dc.html`
  }
  return name
}

/** A new artboard: an empty page, or one holding `shape` (a drawn shape's HTML) alone. */
export function addBoard(
  project: CanvasProject,
  spec: { x: number; y: number; w: number; h: number; title: string },
  shape?: string
): string {
  const name = freeBoardName(project, spec.title)
  project.manifest.boards[name] = { ...spec }
  project.manifest.order = [...(project.manifest.order ?? []), name]
  const source =
    shape === undefined
      ? BLANK_BOARD(spec.title, spec.w, spec.h)
      : SHAPE_BOARD(spec.title, spec.w, spec.h, shape)
  project.files.set(name, { name, source, dirty: true })
  project.manifestDirty = true
  return name
}

export function addNote(project: CanvasProject, note: NoteSpec): string {
  let id = 'note1'
  const notes: Partial<Record<string, NoteSpec>> = project.manifest.notes
  for (let n = 2; notes[id]; n++) id = `note${n}`
  project.manifest.notes[id] = note
  project.manifestDirty = true
  return id
}

/** The pages the project shows: its own, or one page that holds everything. */
export function projectPages(project: CanvasProject): PageSpec[] {
  const pages = project.manifest.pages ?? []
  if (pages.length > 0) return pages
  return [
    {
      id: 'page-1',
      title: 'Page 1',
      boards: Object.keys(project.manifest.boards),
      notes: Object.keys(project.manifest.notes)
    }
  ]
}

export function addPage(project: CanvasProject): PageSpec {
  const pages = projectPages(project)
  // The implicit first page becomes a real one, so the new page has a sibling to sit beside.
  if (!project.manifest.pages?.length) project.manifest.pages = pages
  const page: PageSpec = {
    id: `page-${Date.now().toString(36)}`,
    title: `Page ${pages.length + 1}`,
    boards: [],
    notes: []
  }
  project.manifest.pages = [...(project.manifest.pages ?? []), page]
  project.manifestDirty = true
  return page
}

/**
 * Takes a page off the canvas with its artboards and notes; the artboards' files stay in the
 * folder, unlisted. The last page stays: a canvas always has one.
 */
export function deletePage(project: CanvasProject, id: string): boolean {
  const pages = project.manifest.pages ?? []
  const page = pages.find((entry) => entry.id === id)
  if (!page || pages.length <= 1) return false
  project.manifest.boards = omit(project.manifest.boards, page.boards)
  project.manifest.notes = omit(project.manifest.notes, page.notes)
  const gone = new Set(page.boards)
  project.manifest.order = (project.manifest.order ?? []).filter((name) => !gone.has(name))
  project.manifest.pages = pages.filter((entry) => entry !== page)
  project.manifestDirty = true
  return true
}

/** Makes the implicit first page a real one, so it can be renamed or moved. */
export function materializePages(project: CanvasProject): PageSpec[] {
  if (!project.manifest.pages?.length) project.manifest.pages = projectPages(project)
  return project.manifest.pages
}

export function renamePage(project: CanvasProject, id: string, title: string): void {
  const page = materializePages(project).find((entry) => entry.id === id)
  if (page) page.title = title
}

/** Moves a page to sit before the page at `index` (the end when past the last). */
export function movePage(project: CanvasProject, id: string, index: number): void {
  const pages = materializePages(project)
  const from = pages.findIndex((entry) => entry.id === id)
  if (from === -1) return
  const [page] = pages.splice(from, 1)
  pages.splice(from < index ? index - 1 : index, 0, page)
}

/** Moves artboards and notes onto another page, where they keep their places. */
export function moveToPage(
  project: CanvasProject,
  items: { boards: string[]; notes: string[] },
  id: string
): void {
  const pages = materializePages(project)
  const target = pages.find((entry) => entry.id === id)
  if (!target) return
  const boards = new Set(items.boards)
  const notes = new Set(items.notes)
  for (const page of pages) {
    if (page === target) continue
    page.boards = page.boards.filter((name) => !boards.has(name))
    page.notes = page.notes.filter((note) => !notes.has(note))
  }
  target.boards = [
    ...target.boards,
    ...items.boards.filter((name) => !target.boards.includes(name))
  ]
  target.notes = [...target.notes, ...items.notes.filter((note) => !target.notes.includes(note))]
}

/** Writes changed artboards and the manifest to the project's folder. */
export async function saveProject(project: CanvasProject): Promise<number> {
  const { source } = project
  if (!canWrite(source)) return 0
  let written = 0
  for (const file of project.files.values()) {
    if (!file.dirty) continue
    file.modified = await writeFile(source, file.name, file.source)
    file.dirty = false
    written++
  }
  if (project.manifestDirty) {
    await writeFile(source, MANIFEST, `${JSON.stringify(project.manifest, null, 2)}\n`)
    project.manifestDirty = false
    written++
  }
  return written
}

/** Moves a project into a folder the person picks, as Save As does. */
export async function saveProjectTo(
  project: CanvasProject,
  folder: FileSystemDirectoryHandle
): Promise<void> {
  project.source = { kind: 'directory', root: folder, folder }
  for (const file of project.files.values()) file.dirty = true
  project.manifestDirty = true
  await saveProject(project)
}

/**
 * Artboards whose files changed on disk since the editor read them, as when an agent edits them,
 * read but not yet taken in: the caller takes them only if nothing changed here meanwhile.
 * A file the editor has unsaved changes in keeps them, and one whose text is what the editor
 * already has (its own save) only has its time noted.
 */
export async function changedOnDisk(project: CanvasProject): Promise<BoardFile[]> {
  const { source } = project
  if (!canWrite(source)) return []
  const times = await fileTimes(source, Object.keys(project.manifest.boards))
  const changed: BoardFile[] = []
  for (const [name, modified] of times) {
    const known = project.files.get(name)
    if (known?.dirty) continue
    if (known?.modified === modified) continue
    const text = await readFile(source, name)
    if (text === null) continue
    if (known && !known.dirty && known.source === text) {
      known.modified = modified
      continue
    }
    changed.push({ name, source: text, dirty: false, modified })
  }
  return changed
}

/**
 * Reads `canvas.json` again, for artboards an agent added or moved: the manifest on disk when it
 * differs from the editor's, else null. The caller takes it only if nothing changed here meanwhile.
 */
export async function manifestOnDisk(project: CanvasProject): Promise<CanvasManifest | null> {
  if (!canWrite(project.source) || project.manifestDirty) return null
  const text = await readFile(project.source, MANIFEST)
  if (text === null) return null
  const next = parseManifest(text)
  return JSON.stringify(next) === JSON.stringify(project.manifest) ? null : next
}

/** A project's brand and token files besides its artboards, as `brand/` reads and writes them. */
const BRAND_PATHS = [
  'brand.json',
  'tokens.json',
  'tokens/$metadata.json',
  'tokens/$themes.json',
  'tokens/build/tokens.css'
]

/**
 * A project from its files by path, as a team server keeps it (`cloud.ts`): `canvas.json` and
 * the artboards it names. Without a manifest it is a new, empty canvas called `title`.
 */
export function projectFromFiles(
  texts: Readonly<Partial<Record<string, string>>>,
  source: ProjectSource,
  title: string
): CanvasProject {
  const text = texts[MANIFEST]
  const manifest = text === undefined ? emptyManifest(title) : parseManifest(text)
  const files = new Map<string, BoardFile>()
  for (const name of Object.keys(manifest.boards)) {
    const board = texts[name]
    if (board !== undefined) files.set(name, { name, source: board, dirty: false })
  }
  return { manifest, files, source, manifestDirty: text === undefined }
}

/**
 * Every text file of a project as it is now, by path: the manifest and artboards as the editor
 * holds them, and its brand and token files from where it is saved, for copying it elsewhere,
 * such as to a team server.
 */
export async function projectTexts(project: CanvasProject): Promise<Record<string, string>> {
  const texts: Record<string, string> = {}
  const tokenSets = ((await listJSON(project.source, 'tokens/')) ?? []).map(
    (name) => `tokens/${name}`
  )
  await Promise.all(
    [...BRAND_PATHS, ...tokenSets].map(async (path) => {
      const text = await readFile(project.source, path).catch(() => null)
      if (text !== null) texts[path] = text
    })
  )
  for (const file of project.files.values()) texts[file.name] = file.source
  texts[MANIFEST] = `${JSON.stringify(project.manifest, null, 2)}\n`
  return texts
}
