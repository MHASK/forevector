/**
 * The open project's design tokens, in Tokens Studio's multi-file layout under `tokens/` (or one
 * `tokens.json`): loaded with the project, saved a moment after each edit, read again when someone
 * else changes them. Every save also writes `tokens/build/tokens.css`, which artboards and code
 * link to use the variables.
 */
import { useIntervalFn } from '@vueuse/core'
import { shallowRef, watch } from 'vue'

import { errorMessage } from '@onnich/std/errors'

import {
  canWrite,
  fileTimes,
  listJSON,
  readFile,
  removeFile,
  writeFile,
  type ProjectSource
} from '@/app/forevector/canvas/files'
import { project, scan } from '@/app/forevector/canvas/state'

import { collections, exportCode, freeName, themesFor } from '../variables'
import {
  metadataJSON,
  setJSON,
  storeFromFiles,
  storeFromSingleFile,
  themesJSON,
  type TokenStore
} from './tokens'

const DIR = 'tokens/'
const METADATA = `${DIR}$metadata.json`
const THEMES = `${DIR}$themes.json`
const SINGLE_FILE = 'tokens.json'
export const BUILD_CSS = `${DIR}build/tokens.css`

export const tokens = shallowRef<TokenStore | null>(null)
export const tokensError = shallowRef<string | null>(null)

/**
 * What the built CSS is made from: the project's own tokens by default; the design system sets
 * this to the project's tokens on top of its layers, so inherited variables are in the file too.
 */
let buildFrom: () => TokenStore | null = () => tokens.value
export function setBuildSource(source: () => TokenStore | null): void {
  buildFrom = source
}

/** tokens/build/tokens.css as it is written: the build source's variables, else the store's. */
export function builtCSS(store: TokenStore): string {
  return exportCode(buildFrom() ?? store, 'css')
}

let saving = false
let saveTimer: ReturnType<typeof setTimeout> | undefined
let modified: number | undefined
/** Set files of modes and collections removed since the last save, deleted on the next one. */
const removed = new Set<string>()
const SAVE_DELAY_MS = 400
const WATCH_INTERVAL_MS = 2000

function parseJSON(text: string | null): unknown {
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** The tokens in a folder, in Tokens Studio's multi-file layout or one `tokens.json`; null if none. */
export async function readTokenStore(source: ProjectSource): Promise<TokenStore | null> {
  const metadata = parseJSON(await readFile(source, METADATA))
  const order =
    metadata && typeof metadata === 'object' && 'tokenSetOrder' in metadata
      ? metadata.tokenSetOrder
      : null
  const listed = Array.isArray(order)
    ? order.filter((name): name is string => typeof name === 'string')
    : ((await listJSON(source, DIR)) ?? []).map((name) => name.replace(/\.json$/, ''))
  if (listed.length === 0) {
    const single = parseJSON(await readFile(source, SINGLE_FILE))
    return single ? storeFromSingleFile(single) : null
  }
  const files: Record<string, unknown> = {}
  await Promise.all(
    listed.map(async (name) => {
      files[name] = parseJSON(await readFile(source, `${DIR}${name}.json`)) ?? {}
    })
  )
  return storeFromFiles(files, parseJSON(await readFile(source, THEMES)), metadata)
}

async function loadTokens(): Promise<void> {
  const current = project.value
  tokens.value = null
  tokensError.value = null
  if (!current) return
  try {
    const store = await readTokenStore(current.source)
    if (project.value !== current) return
    tokens.value = store
    modified = (await fileTimes(current.source, [METADATA])).get(METADATA)
  } catch (error) {
    tokensError.value = errorMessage(error)
  }
}

async function saveTokens(): Promise<void> {
  const current = project.value
  const store = tokens.value
  if (!current || !store || !canWrite(current.source)) {
    saving = false
    return
  }
  const { source } = current
  try {
    for (const set of store.sets) {
      if (!set.layer) await writeFile(source, `${DIR}${set.name}.json`, setJSON(set.tokens))
    }
    const withModes = collections(store).some((collection) => collection.modes.length > 1)
    await writeFile(source, THEMES, themesJSON(withModes ? themesFor(store) : store.themes))
    await writeFile(source, BUILD_CSS, builtCSS(store))
    modified = await writeFile(source, METADATA, metadataJSON(store))
    tokensError.value = null
    // Files of removed modes and collections go last: one that cannot go must not stop the save.
    for (const name of removed) {
      if (store.sets.some((set) => set.name === name)) continue
      await removeFile(source, `${DIR}${name}.json`).catch(() => undefined)
    }
    removed.clear()
  } catch (error) {
    tokensError.value = errorMessage(error)
  } finally {
    saving = false
  }
}

/** Changes the tokens on a copy (so views update) and saves them; a project without any starts empty. */
export function editTokens(change: (store: TokenStore) => void): void {
  const store = tokens.value ?? { sets: [], themes: [] }
  const next = structuredClone(store)
  const before = new Set(next.sets.map((set) => set.name))
  change(next)
  for (const name of before) if (!next.sets.some((set) => set.name === name)) removed.add(name)
  tokens.value = next
  saving = true
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void saveTokens(), SAVE_DELAY_MS)
}

const HUES: [number, string][] = [
  [15, 'red'],
  [40, 'orange'],
  [65, 'yellow'],
  [150, 'green'],
  [190, 'teal'],
  [250, 'blue'],
  [290, 'purple'],
  [335, 'pink'],
  [360, 'red']
]

/** A palette name for a color as designers write them: its hue family and a 50–950 step. */
export function colorFamily(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const lightness = (max + min) / 2
  const chroma = max - min
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * lightness - 1))
  let hue = 0
  if (chroma > 0 && max === r) hue = 60 * (((g - b) / chroma + 6) % 6)
  else if (chroma > 0 && max === g) hue = 60 * ((b - r) / chroma + 2)
  else if (chroma > 0) hue = 60 * ((r - g) / chroma + 4)
  const family =
    saturation < 0.12 || chroma < 0.06
      ? 'gray'
      : (HUES.find(([limit]) => hue < limit)?.[1] ?? 'red')
  if (lightness >= 0.99) return 'white'
  if (lightness <= 0.02) return 'black'
  const step = Math.min(950, Math.max(50, Math.round((1 - lightness) * 10) * 100))
  return `${family}.${step}`
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Tokens to start from: a Palette of the colors the artboards use, and a Semantic collection with
 * Light and Dark modes whose background, text and accent point at the palette, as an example of
 * the layers a design system grows into.
 */
export function startTokens(fromCanvas: boolean): void {
  const colors = fromCanvas ? scan.value.colors.filter((color) => /^#[\dA-F]{6}$/i.test(color)) : []
  const palette = colors.length > 0 ? colors : ['#FFFFFF', '#0A1220', '#2563EB']
  const sorted = [...palette].sort((a, b) => luminance(b) - luminance(a))
  const taken: string[] = []
  const byStep = (value: string) => {
    const [family, step = '0'] = colorFamily(value).split('.')
    return `${family}.${step.padStart(3, '0')}`
  }
  const named = palette
    .toSorted((a, b) => byStep(a).localeCompare(byStep(b)))
    .map((value) => {
      const name = freeName(taken, `color.${colorFamily(value)}`)
      taken.push(name)
      return { name, value }
    })
  const nameOf = (value: string) =>
    named.find((entry) => entry.value === value)?.name ?? named[0].name
  const lightest = nameOf(sorted[0])
  const darkest = nameOf(sorted.at(-1) ?? sorted[0])
  const accent = nameOf(
    palette.find((value) => {
      const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(value.slice(at, at + 2), 16))
      return Math.max(r, g, b) - Math.min(r, g, b) > 80
    }) ?? sorted[Math.floor(sorted.length / 2)]
  )
  const semantic = (bg: string, text: string, set: string) => [
    { name: 'background.default', type: 'color' as const, value: `{${bg}}`, description: '', set },
    { name: 'text.default', type: 'color' as const, value: `{${text}}`, description: '', set },
    { name: 'accent.default', type: 'color' as const, value: `{${accent}}`, description: '', set }
  ]
  tokens.value = {
    sets: [
      {
        name: 'Palette',
        tokens: named.map((entry) => ({
          ...entry,
          type: 'color' as const,
          description: '',
          set: 'Palette'
        }))
      },
      { name: 'Semantic/Light', tokens: semantic(lightest, darkest, 'Semantic/Light') },
      { name: 'Semantic/Dark', tokens: semantic(darkest, lightest, 'Semantic/Dark') },
      {
        name: 'Spacing',
        tokens: [
          { name: 'space.base', type: 'dimension', value: '4px', description: '', set: 'Spacing' },
          {
            name: 'space.sm',
            type: 'dimension',
            value: '{space.base} * 2',
            description: '',
            set: 'Spacing'
          },
          {
            name: 'space.md',
            type: 'dimension',
            value: '{space.base} * 4',
            description: '',
            set: 'Spacing'
          },
          {
            name: 'space.lg',
            type: 'dimension',
            value: '{space.base} * 6',
            description: '',
            set: 'Spacing'
          },
          { name: 'radius.md', type: 'dimension', value: '8px', description: '', set: 'Spacing' }
        ]
      }
    ],
    themes: []
  }
  saving = true
  void saveTokens()
}

/** Loads the tokens again when their files changed on disk, unless this tab is saving them by then. */
async function reloadIfChanged(source: ProjectSource): Promise<void> {
  const time = (await fileTimes(source, [METADATA])).get(METADATA)
  if (time !== undefined && time !== modified && !saving) await loadTokens()
}

export function useTokenSync(): void {
  watch(project, () => void loadTokens(), { immediate: true })
  useIntervalFn(() => {
    const current = project.value
    if (!current || !canWrite(current.source) || saving) return
    void reloadIfChanged(current.source)
  }, WATCH_INTERVAL_MS)
}
