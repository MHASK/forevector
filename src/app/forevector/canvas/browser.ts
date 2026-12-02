/**
 * The browser features the canvas uses that not every browser has: picking a folder to work in,
 * picking a color from the screen, and saving a file.
 */
import { isAbortError } from '@open-pencil/std/errors'

import { downloadBlob } from '@/app/document/io/browser'

type DirectoryPicker = (options?: {
  mode?: 'read' | 'readwrite'
}) => Promise<FileSystemDirectoryHandle>
interface EyeDropperInstance {
  open: () => Promise<{ sRGBHex: string }>
}
type EyeDropperConstructor = new () => EyeDropperInstance

function directoryPicker(): DirectoryPicker | null {
  const picker: unknown = Reflect.get(window, 'showDirectoryPicker')
  return typeof picker === 'function' ? (picker.bind(window) as DirectoryPicker) : null
}

function eyeDropper(): EyeDropperConstructor | null {
  const constructor: unknown = Reflect.get(window, 'EyeDropper')
  return typeof constructor === 'function' ? (constructor as EyeDropperConstructor) : null
}

export const canPickFolder = directoryPicker() !== null
export const canPickColor = eyeDropper() !== null

/** Asks for a folder to read and write; rejects with an `AbortError` when the person cancels. */
export function pickFolder(): Promise<FileSystemDirectoryHandle> {
  const picker = directoryPicker()
  if (!picker) return Promise.reject(new Error('This browser cannot open folders.'))
  return picker({ mode: 'readwrite' })
}

/** A color picked from anywhere on screen, as uppercase hex; null when the person cancels. */
export async function pickScreenColor(): Promise<string | null> {
  const Dropper = eyeDropper()
  if (!Dropper) return null
  try {
    const result = await new Dropper().open()
    return result.sRGBHex.toUpperCase()
  } catch (error) {
    if (isAbortError(error)) return null
    throw error
  }
}

export function downloadText(text: string, filename: string, mime = 'text/html'): void {
  downloadBlob(new Blob([text], { type: mime }), filename, mime)
}
