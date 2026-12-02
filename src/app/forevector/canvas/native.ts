/**
 * Canvas projects in a folder on this computer, for the desktop app, whose web view has no folder
 * picker: the system's folder dialog picks it, and the app reads and writes only inside the
 * folder picked (the dialog grants that folder, nothing else, for as long as the app runs).
 */
import { open } from '@tauri-apps/plugin-dialog'
import { mkdir, readDir, readFile, remove, stat, writeFile } from '@tauri-apps/plugin-fs'

const decoder = new TextDecoder()
const encoder = new TextEncoder()

/** A path inside the project's folder; names use `/`, which every desktop system takes. */
function inside(folder: string, name: string): string {
  return `${folder.replace(/[\\/]+$/, '')}/${name}`
}

/** The folder picked, or null when the person cancels. */
export async function pickNativeFolder(): Promise<string | null> {
  const picked = await open({ directory: true, recursive: true })
  return typeof picked === 'string' ? picked : null
}

export async function nativeRead(folder: string, name: string): Promise<string | null> {
  const bytes = await readFile(inside(folder, name)).catch(() => null)
  return bytes ? decoder.decode(bytes) : null
}

async function modified(path: string): Promise<number | undefined> {
  const info = await stat(path).catch(() => null)
  return info?.mtime?.getTime()
}

/** Writes a file, making its folders first, and says when it changed. */
export async function nativeWrite(
  folder: string,
  name: string,
  data: string | Blob
): Promise<number | undefined> {
  const path = inside(folder, name)
  const parent = name.split('/').slice(0, -1).join('/')
  if (parent) await mkdir(inside(folder, parent), { recursive: true }).catch(() => undefined)
  const bytes =
    typeof data === 'string' ? encoder.encode(data) : new Uint8Array(await data.arrayBuffer())
  await writeFile(path, bytes)
  return modified(path)
}

export async function nativeTimes(folder: string, names: string[]): Promise<Map<string, number>> {
  const times = new Map<string, number>()
  await Promise.all(
    names.map(async (name) => {
      const time = await modified(inside(folder, name))
      if (time !== undefined) times.set(name, time)
    })
  )
  return times
}

export async function nativeRemove(folder: string, name: string): Promise<void> {
  await remove(inside(folder, name)).catch(() => undefined)
}

/** The JSON files directly inside a folder of the project, by name. */
export async function nativeListJSON(folder: string, sub: string): Promise<string[]> {
  const entries = await readDir(sub ? inside(folder, sub) : folder).catch(() => [])
  return entries
    .filter((entry) => entry.isFile && entry.name.endsWith('.json') && !entry.name.startsWith('$'))
    .map((entry) => entry.name)
}

/** The folder that holds `canvas.json`: the one picked, or its `project` folder; null if neither. */
export async function nativeManifestFolder(root: string): Promise<string | null> {
  for (const candidate of [root, inside(root, 'project')]) {
    if ((await nativeRead(candidate, 'canvas.json')) !== null) return candidate
  }
  return null
}

/** The folder's name, as the file's location line shows it. */
export function nativeFolderName(folder: string): string {
  return folder.split(/[\\/]/).findLast(Boolean) ?? folder
}
