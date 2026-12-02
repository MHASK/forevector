/**
 * Exporting what is selected, as Figma's Export section does: a list of settings, each a size, a
 * suffix and a format, and one button that writes a file for each. PNG and JPG are drawn from the
 * same vector SVG the SVG format writes; HTML is the artboard's page, or the element in it.
 */
import { shallowReactive } from 'vue'

import { downloadBlob } from '@/app/document/io/browser'

import { boardDocument, projectBaseURL } from './project'
import { atPath, boardSpec, pageBoards, pathOf, project } from './state'
import { boardSVG } from './svg'

export type ExportFormat = 'PNG' | 'JPG' | 'SVG' | 'HTML'

export interface ExportSetting {
  id: number
  /** Figma's size field: a scale (`2x`), or a width (`512w`) or height (`512h`) in pixels. */
  size: string
  suffix: string
  format: ExportFormat
}

export const EXPORT_FORMATS: ExportFormat[] = ['PNG', 'JPG', 'SVG', 'HTML']
export const EXPORT_SIZES = ['0.5x', '0.75x', '1x', '1.5x', '2x', '3x', '4x', '512w', '512h']

/** Formats a size applies to: vectors and pages export at their own size. */
export function sized(format: ExportFormat): boolean {
  return format === 'PNG' || format === 'JPG'
}

/** What is being exported: an artboard, one element of it, or a slice of the canvas. */
export interface ExportSubject {
  board: string
  element: Element | null
  /** A slice's note: the region of the canvas it marks, whatever artboards lie under it. */
  slice?: string
}

/** One key per artboard, element or slice, which its export settings are kept under. */
export function subjectKey(subject: ExportSubject): string {
  if (subject.slice) return `slice:${subject.slice}`
  return subject.element ? `${subject.board}#${pathOf(subject.element).join('.')}` : subject.board
}

/** Each selection's export settings while the canvas is open, as Figma keeps them per layer. */
export const exportSettings = shallowReactive(new Map<string, ExportSetting[]>())
let nextSettingId = 1

export function addExportSetting(key: string): void {
  const current = exportSettings.get(key) ?? []
  // As Figma: the first setting is 1x PNG, each next one a size up from the last.
  const last = current.at(-1)
  const size = last ? (EXPORT_SIZES[EXPORT_SIZES.indexOf(last.size) + 1] ?? last.size) : '1x'
  const format = last?.format ?? 'PNG'
  exportSettings.set(key, [...current, { id: nextSettingId++, size, suffix: '', format }])
}

export function updateExportSetting(key: string, id: number, change: Partial<ExportSetting>): void {
  const current = exportSettings.get(key) ?? []
  exportSettings.set(
    key,
    current.map((setting) => (setting.id === id ? { ...setting, ...change } : setting))
  )
}

export function removeExportSetting(key: string, id: number): void {
  exportSettings.set(
    key,
    (exportSettings.get(key) ?? []).filter((setting) => setting.id !== id)
  )
}

/** The subject's name, as its layer name gives the file's. */
export function subjectName(subject: ExportSubject): string {
  if (subject.slice) return project.value?.manifest.notes[subject.slice]?.text ?? 'Slice'
  const spec = boardSpec(subject.board)
  const title = spec?.title ?? subject.board.replace(/\.dc\.html$|\.html$/, '')
  return subject.element ? `${title} – ${subject.element.localName}` : title
}

function fileStem(name: string): string {
  return name.replaceAll(/[\\/:*?"<>|]+/g, '-').trim() || 'artboard'
}

/** The page the canvas shows for the artboard, which element paths point into. */
function subjectPage(subject: ExportSubject) {
  const current = project.value
  const file = current?.files.get(subject.board)
  const spec = boardSpec(subject.board)
  if (!current || !file || !spec) throw new Error('The artboard is not open')
  const base = projectBaseURL(current)
  return { source: boardDocument(file.source, base), base, spec, file }
}

function overlaps(a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/**
 * A slice as one drawing: each artboard under it drawn where it lies on the canvas, cut to the
 * slice's box, as Figma's slice exports whatever is under it.
 */
async function sliceSVG(id: string): Promise<string> {
  const note = project.value?.manifest.notes[id]
  if (!note) throw new Error('The slice is gone')
  const box = { x: note.x, y: note.y, w: note.w ?? 1, h: note.h ?? 1 }
  const parts: string[] = []
  for (const board of pageBoards.value) {
    const spec = boardSpec(board)
    if (!spec || !overlaps(spec, box)) continue
    const drawing = await subjectSVG({ board, element: null })
    parts.push(
      drawing
        .replace(/^\s*<\?xml[^>]*>\s*/, '')
        .replace(/^<svg/, `<svg x="${spec.x}" y="${spec.y}"`)
    )
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${box.w}" height="${box.h}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}">${parts.join('')}</svg>`
}

export async function subjectSVG(subject: ExportSubject): Promise<string> {
  if (subject.slice) return sliceSVG(subject.slice)
  const { source, base, spec } = subjectPage(subject)
  return boardSVG({
    source,
    width: spec.w,
    height: spec.h,
    name: subjectName(subject),
    baseURL: base ?? undefined,
    path: subject.element ? pathOf(subject.element) : undefined
  })
}

/** The subject as its own page: the artboard's file, or the element alone in the artboard's head. */
function subjectHTML(subject: ExportSubject, svg?: string): string {
  // A slice has no page of its own: its drawing, on one.
  if (subject.slice)
    return `<!doctype html>\n<html><body style="margin:0">${svg ?? ''}</body></html>\n`
  const { source, file } = subjectPage(subject)
  if (!subject.element) return file.source
  const doc = new DOMParser().parseFromString(source, 'text/html')
  const element = atPath(doc.body, pathOf(subject.element))
  if (!element) throw new Error('The element is no longer in the artboard’s file')
  doc.body.replaceChildren(element)
  for (const editorStyle of doc.querySelectorAll('[data-fv-editor], base')) editorStyle.remove()
  return `<!doctype html>\n${doc.documentElement.outerHTML}\n`
}

function svgSize(svg: string): { width: number; height: number } {
  const match = /<svg[^>]*\swidth="([\d.]+)"[^>]*\sheight="([\d.]+)"/.exec(svg)
  return { width: Number(match?.[1] ?? 1), height: Number(match?.[2] ?? 1) }
}

/** How much a size scales a drawing of this size by. */
export function sizeScale(size: string, width: number, height: number): number {
  const value = Number.parseFloat(size)
  if (!Number.isFinite(value) || value <= 0) return 1
  if (size.endsWith('w')) return value / width
  if (size.endsWith('h')) return value / height
  return value
}

/** The SVG drawn onto a canvas at the scale, as PNG or JPG (on white, which JPG has no alpha for). */
export async function rasterize(svg: string, scale: number, type: 'image/png' | 'image/jpeg') {
  const { width, height } = svgSize(svg)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale))
    )
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser cannot draw the picture')
    if (type === 'image/jpeg') {
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await canvas.convertToBlob({ type, quality: 0.92 })
  } finally {
    URL.revokeObjectURL(url)
  }
}

const MIME: Record<ExportFormat, string> = {
  PNG: 'image/png',
  JPG: 'image/jpeg',
  SVG: 'image/svg+xml',
  HTML: 'text/html'
}

/** A file name as Figma writes it: the layer's name, the suffix (or `@2x` for a scale), the format. */
function fileName(subject: ExportSubject, setting: ExportSetting): string {
  const automatic = sized(setting.format) && setting.size !== '1x' ? `@${setting.size}` : ''
  const extension = setting.format === 'JPG' ? 'jpg' : setting.format.toLowerCase()
  return `${fileStem(subjectName(subject))}${setting.suffix || automatic}.${extension}`
}

export async function renderExport(
  subject: ExportSubject,
  setting: ExportSetting,
  svg?: string
): Promise<{ blob: Blob; filename: string }> {
  const filename = fileName(subject, setting)
  if (setting.format === 'HTML') {
    const drawing = subject.slice ? (svg ?? (await subjectSVG(subject))) : undefined
    return { blob: new Blob([subjectHTML(subject, drawing)], { type: MIME.HTML }), filename }
  }
  const vectors = svg ?? (await subjectSVG(subject))
  if (setting.format === 'SVG') {
    return { blob: new Blob([vectors], { type: MIME.SVG }), filename }
  }
  const { width, height } = svgSize(vectors)
  const type = setting.format === 'JPG' ? 'image/jpeg' : 'image/png'
  const blob = await rasterize(vectors, sizeScale(setting.size, width, height), type)
  return { blob, filename }
}

/** Writes a file for each setting, drawing the vectors once for all of them. */
export async function exportSubject(subject: ExportSubject, settings: ExportSetting[]) {
  const needsVectors = settings.some((setting) => setting.format !== 'HTML')
  const svg = needsVectors ? await subjectSVG(subject) : undefined
  for (const setting of settings) {
    const { blob, filename } = await renderExport(subject, setting, svg)
    downloadBlob(blob, filename, MIME[setting.format])
  }
}

/** Figma's "Copy as": the subject on the clipboard as SVG markup, a PNG picture, HTML or CSS. */
export async function copySubjectAs(
  subject: ExportSubject,
  kind: 'SVG' | 'PNG' | 'HTML' | 'CSS'
): Promise<void> {
  if (kind === 'PNG') {
    const { blob } = await renderExport(subject, { id: 0, size: '2x', suffix: '', format: 'PNG' })
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return
  }
  if (kind === 'SVG') {
    await navigator.clipboard.writeText(await subjectSVG(subject))
    return
  }
  const text =
    kind === 'HTML'
      ? (subject.element?.outerHTML ?? subjectHTML(subject))
      : (subject.element?.getAttribute('style') ?? '')
  await navigator.clipboard.writeText(text)
}
