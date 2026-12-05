/**
 * The open project's brand kit: read from `brand.json` beside `canvas.json`, saved back a moment
 * after each edit, and read again when an agent or a teammate changes the file. Writing the agent
 * guides puts the same rules where every agent CLI looks for them.
 */
import { useIntervalFn } from '@vueuse/core'
import { shallowRef, watch } from 'vue'

import { errorMessage } from '@onnich/std/errors'

import { canWrite, fileTimes, readFile, writeFile, type ProjectSource } from '../files'
import { project, scan } from '../state'
import { BRAND_FILE, emptyBrand, parseBrand, type BrandKit, type TaskKind } from './schema'

export const brand = shallowRef<BrandKit | null>(null)
export const brandError = shallowRef<string | null>(null)
/** The project has no brand kit yet, as opposed to one still loading. */
export const brandMissing = shallowRef(false)
/** A request the Brand panel hands to the chat (fix a finding, draw a component's states). */
export const agentDraft = shallowRef<{ kind: TaskKind; text: string } | null>(null)

let modified: number | undefined
let saveTimer: ReturnType<typeof setTimeout> | undefined
/** An edit is waiting to be saved, or being saved: the file on disk is older than the kit here. */
let saving = false
/** How long saving waits after an edit, so typing in a field writes the file once. */
const SAVE_DELAY_MS = 400
/** How often the file is checked for changes made outside the editor. */
const WATCH_INTERVAL_MS = 2000

async function loadBrand(): Promise<void> {
  const current = project.value
  brand.value = null
  brandError.value = null
  brandMissing.value = false
  modified = undefined
  if (!current) return
  try {
    const text = await readFile(current.source, BRAND_FILE)
    if (project.value !== current) return
    if (text === null) {
      brandMissing.value = true
      return
    }
    brand.value = parseBrand(text)
    modified = (await fileTimes(current.source, [BRAND_FILE])).get(BRAND_FILE)
  } catch (error) {
    brandError.value = errorMessage(error)
  }
}

async function saveBrand(): Promise<void> {
  const current = project.value
  const kit = brand.value
  if (!current || !kit || !canWrite(current.source)) return
  saving = true
  try {
    modified = await writeFile(current.source, BRAND_FILE, `${JSON.stringify(kit, null, 2)}\n`)
    brandError.value = null
  } catch (error) {
    brandError.value = errorMessage(error)
  } finally {
    saving = false
  }
}

function scheduleBrandSave(): void {
  saving = true
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void saveBrand(), SAVE_DELAY_MS)
}

/** Changes the kit and saves it; the change works on a copy, so watchers see a new kit. */
export function editBrand(change: (kit: BrandKit) => void): void {
  const kit = brand.value
  if (!kit) return
  const next = structuredClone(kit)
  change(next)
  brand.value = next
  scheduleBrandSave()
}

/** A brand kit seeded from what the artboards already use: their colors, type and fonts. */
export function startBrand(fromCanvas: boolean): void {
  const kit = emptyBrand(project.value?.manifest.title ?? '')
  if (fromCanvas) {
    // Colors start as variables (the Palette collection); type and fonts start here.
    const { styles, fonts } = scan.value
    kit.textStyles = styles.map((style) => ({
      name: style.name,
      family: style.family,
      weight: Number.parseInt(style.weight, 10) || 400,
      size: style.size,
      usage: ''
    }))
    kit.fonts = fonts.map((family) => ({ family, source: '', license: '' }))
  }
  brand.value = kit
  brandMissing.value = false
  void saveBrand()
}

/** Loads the brand again when its file changed on disk, unless this tab is saving it by then. */
async function reloadIfChanged(source: ProjectSource): Promise<void> {
  const time = (await fileTimes(source, [BRAND_FILE])).get(BRAND_FILE)
  if (time !== undefined && time !== modified && !saving) await loadBrand()
}

/** Keeps the kit in step with the open project and with `brand.json` on disk. */
export function useBrandSync(): void {
  watch(project, () => void loadBrand(), { immediate: true })
  useIntervalFn(() => {
    const current = project.value
    if (!current || !canWrite(current.source) || saving) return
    void reloadIfChanged(current.source)
  }, WATCH_INTERVAL_MS)
}
