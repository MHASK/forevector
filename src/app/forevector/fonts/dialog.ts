/**
 * The Replace fonts dialog: opened from the font banner or the Text menu, it reads the whole
 * file's missing fonts, offers a replacement for each, and replaces them in one undo step.
 */
import { delay, uniqBy } from 'es-toolkit'
import { reactive, ref, shallowRef, toRaw } from 'vue'

import {
  documentFontStatus,
  fontManager,
  standardFace,
  type FamilyFace
} from '@open-pencil/core/text'

import { useEditorStore } from '@/app/editor/active-store'
import { listFamilies, loadFont } from '@/app/editor/fonts'
import {
  choiceFace,
  faceInFamily,
  faceUseKey,
  filePageIds,
  missingFonts,
  replaceFonts,
  suggestReplacement,
  type FontCatalog,
  type FontChoice,
  type MissingFont
} from '@/app/forevector/fonts/replace'

export const replaceFontsOpen = shallowRef(false)

export function openReplaceFontsDialog(): void {
  replaceFontsOpen.value = true
}

/** A missing face and the face picked to replace it. */
export interface ReplaceFontsRow {
  font: MissingFont
  choice: FontChoice
}

/** How long Replace waits at most for the picked faces to load. */
const PICK_LOAD_WAIT_MS = 3000

/** A family's faces while its own are unknown: each standard weight, upright and italic. */
const STANDARD_FACES: readonly FamilyFace[] = [100, 200, 300, 400, 500, 600, 700, 800, 900].flatMap(
  (weight) => [standardFace(weight, false), standardFace(weight, true)]
)

export function useReplaceFonts() {
  const store = useEditorStore()
  const rows = ref<ReplaceFontsRow[]>([])
  const checking = ref(false)
  const replacing = ref(false)
  /** Each family's faces once read, lightest first, uprights before italics, for the style menus. */
  const facesByFamily = reactive(new Map<string, readonly FamilyFace[]>())
  /** The family last picked in each row, so a family whose faces arrive late doesn't overrule it. */
  const picked = new Map<string, string>()
  let families = new Set<string>()
  let check = 0

  const catalog: FontCatalog = {
    has: (family) => families.has(family) || fontManager.isLoaded(family),
    async faces(family) {
      const faces = await fontManager.familyFaces(family)
      const listed = faces?.length ? faces : STANDARD_FACES
      facesByFamily.set(
        family,
        listed.toSorted((a, b) => a.weight - b.weight || Number(a.italic) - Number(b.italic))
      )
      return faces
    },
    userAgent: typeof navigator === 'undefined' ? undefined : navigator.userAgent
  }

  /** Reads the file's missing fonts and suggests a replacement for each. */
  async function load() {
    const id = ++check
    const graph = store.graph
    checking.value = true
    rows.value = []
    picked.clear()
    try {
      // Pages not shown yet are read in, without their fonts or layout.
      for (const pageId of filePageIds(graph)) await store.loadPageNodes(pageId)
      // Their faces have not been looked for yet: only those a look finds nowhere are missing.
      const { faces } = documentFontStatus(graph, filePageIds(graph))
      await Promise.all(
        faces
          .filter((face) => face.status !== 'available')
          .filter((face) => !fontManager.isFaceMissing(face.family, face.style))
          .map((face) => loadFont(face.family, face.style).catch(() => null))
      )
      families = new Set((await listFamilies().catch(() => [])).map((option) => option.family))
      const fonts = missingFonts(graph)
      const choices = await Promise.all(
        fonts.map((font) => suggestReplacement(graph, font, catalog))
      )
      if (id !== check || graph !== store.graph) return
      rows.value = fonts.map((font, index) => ({ font, choice: choices[index] }))
    } finally {
      if (id === check) checking.value = false
    }
  }

  /** Family picks whose faces are still being read; Replace waits a while for them. */
  const choosing = new Set<Promise<void>>()

  /**
   * Picks `family` for a row, in its face nearest the missing one. The row takes the family at
   * once, in the face the missing one's weight names, and its own nearest face once its faces
   * are read, which can wait on the network.
   */
  function chooseFamily(row: ReplaceFontsRow, family: string): Promise<void> {
    picked.set(row.font.key, family)
    row.choice = { family, ...standardFace(row.font.weight, row.font.italic) }
    const settled = (async () => {
      const choice = await faceInFamily(catalog, family, row.font.weight, row.font.italic)
      if (picked.get(row.font.key) === family) row.choice = choice
    })()
    choosing.add(settled)
    void settled.finally(() => choosing.delete(settled))
    return settled
  }

  /** Picks the face of the row's family that `style` names. */
  function chooseStyle(row: ReplaceFontsRow, style: string) {
    const face = facesOf(row.choice.family).find((candidate) => candidate.style === style)
    if (face) row.choice = { family: row.choice.family, ...face }
  }

  function facesOf(family: string): readonly FamilyFace[] {
    return facesByFamily.get(family) ?? STANDARD_FACES
  }

  /** The style menu of a row: its family's faces, and the one picked where they lack it. */
  function styleOptions(row: ReplaceFontsRow) {
    const faces = facesOf(row.choice.family)
    const listed = faces.some((face) => face.style === row.choice.style)
      ? faces
      : [{ ...row.choice }, ...faces]
    return listed.map((face) => ({ value: face.style, label: face.style }))
  }

  /** Reads the picked families' faces and loads each picked face. */
  async function loadPicks() {
    await Promise.all(choosing)
    const faces = uniqBy(
      rows.value.map((row) => choiceFace(row.choice)),
      faceUseKey
    )
    await Promise.all(faces.map((face) => loadFont(face.family, face.style).catch(() => null)))
  }

  /**
   * Replaces each missing face with its row's pick, once the picks have loaded, so each text is
   * laid out once, in its new face. Web fonts load one after another, behind the font menu's
   * previews, so it waits a while at most: text set in a face still on its way is laid out
   * again once it arrives. False where the file was closed or replaced meanwhile.
   */
  async function replace(): Promise<boolean> {
    if (replacing.value || checking.value || rows.value.length === 0) return false
    replacing.value = true
    const graph = store.graph
    try {
      await Promise.race([loadPicks(), delay(PICK_LOAD_WAIT_MS)])
      if (graph !== store.graph) return false
      const choices = rows.value.map((row) => toRaw(row.choice))
      replaceFonts(store, new Map(rows.value.map((row, index) => [row.font.key, choices[index]])))
      return true
    } finally {
      replacing.value = false
    }
  }

  return { rows, checking, replacing, load, chooseFamily, chooseStyle, styleOptions, replace }
}
