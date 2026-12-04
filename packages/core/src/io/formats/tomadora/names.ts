/**
 * Forevector: the folder's file names, safe on every system and readable in a repository
 * listing, and the reader's check that a path names a file inside the folder.
 *
 * - A file is named `<slug>_<id>`: the layer's name in lowercase ASCII words, then its id with
 *   anything but letters, digits, `.`, `_` and `-` written as `-` (`12:34` becomes `12-34`). The
 *   reader trusts the `id` inside a file, so a name is only what people see.
 * - Two names that only differ in case, or that the cleaning made equal, get `-2`, `-3`, … in the
 *   order they are written, since macOS and Windows folders ignore case.
 */
import { dirname, join } from 'pathe'

import { SLUG_MAX, TOMADORA_EXTENSION } from './constants'
import { TomadoraFormatError } from './errors'

/** The longest file name the writer makes, before its extension. */
const NAME_MAX = 100

/** "Hero · Dark (v2)" → "hero-dark-v2"; empty when nothing of the name is ASCII. */
export function slugOf(name: string): string {
  return name
    .normalize('NFKD')
    .replaceAll(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replaceAll(/-+$/g, '')
}

/**
 * An id as it appears in a file name: `12:34` → `12-34`; dots at either end too, which Windows
 * drops from a folder's name.
 */
export function idInName(id: string): string {
  return id.replaceAll(/[^A-Za-z0-9._-]/g, '-').replaceAll(/^\.+|\.+$/g, '-')
}

/** `<slug>_<id>`, the slug falling back to `fallback` (the layer's type) and kept short. */
export function baseName(name: string, id: string, fallback: string): string {
  const slug = slugOf(name) || slugOf(fallback) || 'layer'
  const tail = `_${idInName(id)}`
  return `${slug.slice(0, Math.max(1, NAME_MAX - tail.length))}${tail}`
}

/** Hands out names in one folder, so no two differ only by case. */
export class FolderNames {
  readonly #taken = new Set<string>()

  /** `base` with `extension`, or `base-2`, `base-3`, … when a name like it is taken. */
  claim(base: string, extension = ''): string {
    for (let n = 1; ; n++) {
      const name = `${n === 1 ? base : `${base}-${n}`}${extension}`
      const key = name.toLowerCase()
      if (this.#taken.has(key)) continue
      this.#taken.add(key)
      return name
    }
  }
}

/** Whether a name or path names a `.tomadora` folder: `Checkout.tomadora`, with or without a slash. */
export function isTomadoraFolderName(name: string): boolean {
  return new RegExp(`\\.${TOMADORA_EXTENSION}[\\\\/]?$`, 'i').test(name)
}

/** Whether a path names a `.tomadora` folder's `document.json`, with either separator. */
export function isTomadoraDocumentPath(name: string): boolean {
  return new RegExp(`\\.${TOMADORA_EXTENSION}[\\\\/]document\\.json$`, 'i').test(name)
}

/**
 * `path` checked as a folder-relative file path: forward slashes only, no empty, `.` or `..`
 * segment, nothing absolute, no drive letter, nothing inside a `.git`.
 */
export function safePath(path: string): string {
  const fail = (why: string) => {
    throw new TomadoraFormatError('unsafe-path', why, path)
  }
  if (path.length === 0 || path.length > 1024) fail('a path must be 1 to 1024 characters')
  if (path.includes('\\') || path.includes('\0')) fail('a path may not hold "\\" or NUL')
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path)) fail('a path must stay inside the folder')
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.' || segment === '..')
      fail('a path must stay inside the folder')
    if (segment.toLowerCase() === '.git') fail('a path may not reach into .git')
  }
  return path
}

/** A reference written in `from` resolved against its folder, then checked. */
export function resolveRef(from: string, ref: string): string {
  safePath(ref)
  return safePath(join(dirname(from), ref))
}

/** `to` as written in `from`: relative to `from`'s folder, which always contains it. */
export function refFrom(from: string, to: string): string {
  const folder = dirname(from)
  return folder === '.' ? to : to.slice(folder.length + 1)
}
