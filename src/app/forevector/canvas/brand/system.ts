/**
 * The design system a project works with: its own brand kit and variables on top of the layers it
 * extends (an organization's, a team's, a campaign's), merged so the nearest layer wins. Checks,
 * agent guides and agent requests all use this merged system; edits go to the project's own layer.
 */
import { watchDebounced } from '@vueuse/core'
import { compact } from 'es-toolkit'
import { computed, shallowRef, watch, type Ref } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { canWrite, readFile, writeFile, type ProjectSource } from '../files'
import { boardBody, boardSpec, frames, pageBoards, project, revision } from '../state'
import { GUIDE_FILES, guideBlock, withGuide, type GuideFile } from './guides'
import { lintBrand, type Finding, type LintBoard, type Story } from './lint'
import { mergeBrand } from './merge'
import { BRAND_FILE, emptyBrand, parseBrand, type BrandKit, type BrandLayer } from './schema'
import { brand } from './store'
import { componentIndex } from './stories'
import { readTokenStore, setBuildSource, tokens } from './token/store'
import { type TokenStore } from './token/tokens'
import { resolveChoice } from './variables'

export interface LoadedLayer {
  ref: BrandLayer
  brand: BrandKit | null
  tokens: TokenStore | null
  error?: string
}

export const layers = shallowRef<LoadedLayer[]>([])

/** Where a layer's files are: an address, or a folder inside the project. */
async function layerSource(source: ProjectSource, path: string): Promise<ProjectSource> {
  const folder = path.endsWith('/') ? path : `${path}/`
  if (/^[a-z][\w+.-]*:\/\//i.test(folder) || folder.startsWith('/')) {
    const base = source.kind === 'url' ? source.base : location.href
    return { kind: 'url', base: new URL(folder, base).href }
  }
  if (source.kind === 'url') return { kind: 'url', base: new URL(folder, source.base).href }
  if (source.kind !== 'directory') throw new Error('Save the canvas to a folder to use this layer')
  let at = source.folder
  for (const part of compact(folder.split('/'))) {
    if (part === '..') throw new Error('A layer outside the project folder needs an address')
    at = await at.getDirectoryHandle(part)
  }
  return { kind: 'directory', root: source.root, folder: at }
}

async function loadLayer(source: ProjectSource, ref: BrandLayer): Promise<LoadedLayer> {
  try {
    const from = await layerSource(source, ref.source)
    const text = await readFile(from, BRAND_FILE)
    const store = await readTokenStore(from)
    if (store) for (const set of store.sets) set.layer = ref.name
    return { ref, brand: text === null ? null : parseBrand(text), tokens: store }
  } catch (error) {
    return { ref, brand: null, tokens: null, error: errorMessage(error) }
  }
}

/** The project's kit on top of its layers. */
export const system = computed<BrandKit | null>(() => {
  const own = brand.value
  const below = layers.value.flatMap((layer) => (layer.brand ? [layer.brand] : []))
  if (!own && below.length === 0) return null
  return mergeBrand([...below, own ?? emptyBrand(project.value?.manifest.title ?? '')])
})

/** The project's variables on top of its layers' (layers' sets first, so the project's win). */
export const systemTokens = computed<TokenStore | null>(() => {
  const own = tokens.value
  const below = layers.value.flatMap((layer) => layer.tokens?.sets ?? [])
  if (!own && below.length === 0) return null
  return { sets: [...below, ...(own?.sets ?? [])], themes: own?.themes ?? [] }
})

/** Every component with its stories, from the kit and from artboards marked with one. */
export const components = computed(() => {
  void revision.value
  const current = project.value
  const boards = current?.manifest.boards ?? {}
  const sources = Object.fromEntries(
    Object.keys(boards).map((name) => [name, current?.files.get(name)?.source ?? ''])
  )
  return componentIndex(system.value?.components ?? [], boards, sources)
})

setBuildSource(() => systemTokens.value)

/** Keeps the layers loaded as the kit's `extends` list changes. */
export function useLayerSync(): void {
  watch(
    () => [project.value, JSON.stringify(brand.value?.extends ?? [])] as const,
    async ([current]) => {
      const refs = brand.value?.extends ?? []
      if (!current || refs.length === 0) {
        layers.value = []
        return
      }
      layers.value = await Promise.all(refs.map((ref) => loadLayer(current.source, ref)))
    },
    { immediate: true }
  )
}

// Checks.

export const findings = shallowRef<Finding[]>([])
/** The checks the workspace runs for now: the graphic side. Writing and imagery rules come later. */
const DESIGN_CHECKS = new Set<Finding['kind']>(['color', 'type', 'component'])
/** How long checks wait after the artboards or the system change, so a burst runs them once. */
const LINT_DELAY_MS = 400

function lintBoards(): LintBoard[] {
  return pageBoards.value.flatMap((name) => {
    const body = boardBody(name)
    return body ? [{ name, title: boardSpec(name)?.title ?? name, body }] : []
  })
}

function stories(): Story[] {
  const boards = project.value?.manifest.boards ?? {}
  return Object.values(boards).flatMap((spec) =>
    spec.component && spec.state ? [{ component: spec.component, state: spec.state }] : []
  )
}

/** The kit with the color variables added to its palette, which the checks hold artboards to. */
function kitForChecks(kit: BrandKit): BrandKit {
  const store = systemTokens.value
  if (!store) return kit
  const colors = resolveChoice(store).flatMap((token) =>
    token.type === 'color' && typeof token.value === 'string'
      ? [{ name: token.name, value: token.value, role: '', usage: '' }]
      : []
  )
  return { ...kit, colors: [...kit.colors, ...colors] }
}

/** Runs the checks again as the artboards or the system change, while `active`. */
export function useBrandFindings(active: Ref<boolean>): void {
  const run = () => {
    const kit = system.value
    findings.value =
      active.value && kit
        ? lintBrand(kitForChecks(kit), lintBoards(), stories()).filter((finding) =>
            DESIGN_CHECKS.has(finding.kind)
          )
        : []
  }
  watchDebounced([active, system, systemTokens, revision, frames], run, {
    debounce: LINT_DELAY_MS,
    immediate: true
  })
}

// Agent guides.

/** Writes the guide block into AGENTS.md, CLAUDE.md and GEMINI.md; returns the files written. */
export async function writeGuides(): Promise<GuideFile[]> {
  const current = project.value
  if (!current) return []
  if (!canWrite(current.source)) {
    throw new Error('Open the project from a folder or the bridge to write agent guides.')
  }
  const kit = system.value ?? emptyBrand(current.manifest.title ?? '')
  const variables = systemTokens.value ? resolveChoice(systemTokens.value) : []
  const written: GuideFile[] = []
  for (const file of Object.keys(GUIDE_FILES) as GuideFile[]) {
    const existing = await readFile(current.source, file)
    await writeFile(current.source, file, withGuide(existing, guideBlock(file, kit, variables)))
    written.push(file)
  }
  return written
}
