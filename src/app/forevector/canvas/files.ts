/**
 * Reading and writing a project's files wherever it lives: a folder picked in the browser, or a
 * folder served by the local bridge (`scripts/fv-bridge.ts`), which can also run agents there, or
 * a store such as a team server's (`cloud.ts`). A project opened from any other address can be
 * read but not saved.
 */
import { useLocalStorage } from '@vueuse/core'
import { compact } from 'es-toolkit'
import * as v from 'valibot'

import { AGENT_IDS, type AgentID } from './brand/schema'
import { nativeListJSON, nativeRead, nativeRemove, nativeTimes, nativeWrite } from './native'

export interface BridgeLink {
  token: string
  agents: Partial<Record<AgentID, { version: string }>>
  folder: string
}

/**
 * A project kept somewhere other than a folder, such as on a team server (`cloud.ts`): its files
 * by path, held here and read at once, which the store sends where it keeps them after each write.
 */
export interface ProjectFileStore {
  /** Whether this person may change the project, or only look at it. */
  readonly writable: boolean
  /** Where the project is, as the file's location line shows it. */
  readonly location: string
  read(path: string): string | null
  /** Takes a file in and says when it changed, as a write to a folder does. */
  write(path: string, data: string | Blob): Promise<number>
  remove(path: string): void
  times(paths: string[]): Map<string, number>
  /** The JSON files directly inside a folder of the project, by name. */
  list(folder: string): string[]
}

export type ProjectSource =
  | { kind: 'directory'; root: FileSystemDirectoryHandle; folder: FileSystemDirectoryHandle }
  | { kind: 'url'; base: string; bridge?: BridgeLink }
  | { kind: 'memory' }
  | { kind: 'store'; store: ProjectFileStore }
  /** A folder on this computer, in the desktop app (`native.ts`): the folder that holds `canvas.json`. */
  | { kind: 'native'; folder: string }

const TOKEN_HEADER = 'X-Forevector-Token'
const BRIDGE_PATH = '.forevector/'

/** Bridge tokens by the bridge's address, kept so a reload stays connected. */
const bridgeTokens = useLocalStorage<Record<string, string>>('forevector:bridge-tokens', {})

/**
 * The token the bridge's link carries after `#bridge=`, taken off the address so it does not stay
 * in history or get shared with the link.
 */
export function takeBridgeToken(base: string): void {
  const match = /(?:^#|&)bridge=([\w-]+)/.exec(location.hash)
  if (!match) return
  const origin = new URL(base, location.href).origin
  bridgeTokens.value = { ...bridgeTokens.value, [origin]: match[1] }
  history.replaceState(history.state, '', location.pathname + location.search)
}

const infoSchema = v.object({
  folder: v.string(),
  agents: v.record(v.string(), v.object({ version: v.string() }))
})

/** The bridge serving this address, if one is and its token is known. */
export async function connectBridge(base: string): Promise<BridgeLink | null> {
  const token = bridgeTokens.value[new URL(base, location.href).origin]
  if (!token) return null
  const response = await fetch(new URL(`${BRIDGE_PATH}bridge`, base), {
    headers: { [TOKEN_HEADER]: token }
  }).catch(() => null)
  if (!response?.ok) return null
  const info = v.safeParse(infoSchema, await response.json().catch(() => null))
  if (!info.success) return null
  const agents: BridgeLink['agents'] = {}
  // The bridge lists only the agents it found.
  const listed: Partial<Record<string, { version: string }>> = info.output.agents
  for (const id of AGENT_IDS) {
    const found = listed[id]
    if (found) agents[id] = found
  }
  return { token, agents, folder: info.output.folder }
}

export function canWrite(source: ProjectSource): boolean {
  if (source.kind === 'store') return source.store.writable
  if (source.kind === 'native') return true
  return source.kind === 'directory' || (source.kind === 'url' && !!source.bridge)
}

/** The file at a path inside a picked folder, such as `tokens/core.json`. */
async function fileHandle(
  folder: FileSystemDirectoryHandle,
  path: string,
  create = false
): Promise<FileSystemFileHandle | null> {
  const parts = path.split('/')
  let at = folder
  for (const part of parts.slice(0, -1)) {
    const next = await at.getDirectoryHandle(part, { create }).catch(() => null)
    if (!next) return null
    at = next
  }
  return at.getFileHandle(parts.at(-1) ?? path, { create }).catch(() => null)
}

export async function readFile(source: ProjectSource, name: string): Promise<string | null> {
  if (source.kind === 'store') return source.store.read(name)
  if (source.kind === 'native') return nativeRead(source.folder, name)
  if (source.kind === 'directory') {
    const handle = await fileHandle(source.folder, name)
    return handle ? (await handle.getFile()).text() : null
  }
  if (source.kind === 'url') {
    const response = await fetch(new URL(name, source.base), { cache: 'no-store' }).catch(
      () => null
    )
    return response?.ok ? response.text() : null
  }
  return null
}

/** Writes a file and says when it last changed, to tell the editor's writes from others'. */
export async function writeFile(
  source: ProjectSource,
  name: string,
  data: string | Blob
): Promise<number | undefined> {
  if (source.kind === 'store') {
    if (!source.store.writable) throw new Error('You can view this canvas but not change it.')
    return source.store.write(name, data)
  }
  if (source.kind === 'native') return nativeWrite(source.folder, name, data)
  if (source.kind === 'directory') {
    const handle = await fileHandle(source.folder, name, true)
    if (!handle) throw new Error(`Could not create ${name}`)
    const writable = await handle.createWritable()
    await writable.write(data)
    await writable.close()
    return (await handle.getFile()).lastModified
  }
  if (source.kind === 'url' && source.bridge) {
    const response = await fetch(new URL(name, source.base), {
      method: 'PUT',
      headers: { [TOKEN_HEADER]: source.bridge.token },
      body: data
    })
    if (!response.ok) throw new Error(`Could not save ${name}: ${await response.text()}`)
    const result = v.safeParse(v.object({ modified: v.number() }), await response.json())
    return result.success ? result.output.modified : undefined
  }
  throw new Error('This project cannot be saved where it is. Save it to a folder first.')
}

/** When each file last changed, for noticing an agent's edits; missing files are left out. */
export async function fileTimes(
  source: ProjectSource,
  names: string[]
): Promise<Map<string, number>> {
  if (source.kind === 'store') return source.store.times(names)
  if (source.kind === 'native') return nativeTimes(source.folder, names)
  const times = new Map<string, number>()
  if (source.kind === 'directory') {
    await Promise.all(
      names.map(async (name) => {
        const handle = await fileHandle(source.folder, name)
        if (handle) times.set(name, (await handle.getFile()).lastModified)
      })
    )
  } else if (source.kind === 'url' && source.bridge) {
    const response = await fetch(new URL(`${BRIDGE_PATH}stat`, source.base), {
      method: 'POST',
      headers: { [TOKEN_HEADER]: source.bridge.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ names })
    }).catch(() => null)
    const result = v.safeParse(
      v.record(v.string(), v.number()),
      response?.ok ? await response.json() : null
    )
    if (result.success)
      for (const [name, time] of Object.entries(result.output)) times.set(name, time)
  }
  return times
}

/** Deletes a file, where the project can be written; a missing file is no error. */
export async function removeFile(source: ProjectSource, name: string): Promise<void> {
  if (source.kind === 'store') {
    if (source.store.writable) source.store.remove(name)
    return
  }
  if (source.kind === 'native') return nativeRemove(source.folder, name)
  if (source.kind === 'directory') {
    const parts = name.split('/')
    let at: FileSystemDirectoryHandle | null = source.folder
    for (const part of parts.slice(0, -1)) {
      at = await at.getDirectoryHandle(part).catch(() => null)
      if (!at) return
    }
    await at.removeEntry(parts.at(-1) ?? name).catch(() => undefined)
  } else if (source.kind === 'url' && source.bridge) {
    const response = await fetch(new URL(name, source.base), {
      method: 'DELETE',
      headers: { [TOKEN_HEADER]: source.bridge.token }
    })
    if (!response.ok && response.status !== 404) throw new Error(`Could not delete ${name}`)
  }
}

/** The JSON files in a folder of the project, where it can be listed; null where it cannot. */
export async function listJSON(source: ProjectSource, folder: string): Promise<string[] | null> {
  if (source.kind === 'store') return source.store.list(folder)
  if (source.kind === 'native') return nativeListJSON(source.folder, folder)
  if (source.kind !== 'directory') return null
  let at: FileSystemDirectoryHandle | null = source.folder
  for (const part of compact(folder.split('/'))) {
    at = await at.getDirectoryHandle(part).catch(() => null)
    if (!at) return []
  }
  const names: string[] = []
  for await (const [name, handle] of at.entries()) {
    if (handle.kind === 'file' && name.endsWith('.json') && !name.startsWith('$')) names.push(name)
  }
  return names
}

export interface AgentRunEvent {
  stream: 'stdout' | 'stderr' | 'exit'
  text?: string
  code?: number
}

/**
 * Runs one agent in the bridge's folder and passes each line it prints as it comes. Aborting the
 * signal stops the agent.
 */
export async function runBridgeAgent(
  source: ProjectSource,
  agent: AgentID,
  prompt: string,
  onEvent: (event: AgentRunEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  if (source.kind !== 'url' || !source.bridge) throw new Error('No bridge is connected')
  const response = await fetch(new URL(`${BRIDGE_PATH}run`, source.base), {
    method: 'POST',
    headers: { [TOKEN_HEADER]: source.bridge.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ agent, prompt }),
    signal
  })
  if (!response.ok || !response.body) throw new Error(await response.text())
  const eventSchema = v.object({
    stream: v.picklist(['stdout', 'stderr', 'exit']),
    text: v.optional(v.string()),
    code: v.optional(v.number())
  })
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    pending += value
    const lines = pending.split('\n')
    pending = lines.pop() ?? ''
    for (const line of lines) {
      const event = v.safeParse(v.pipe(v.string(), v.parseJson(), eventSchema), line)
      if (event.success) onEvent(event.output)
    }
  }
}
