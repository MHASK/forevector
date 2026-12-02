/**
 * The artboard canvas's tools: OpenPencil's own (their names, keys and flyouts, as Figma's
 * toolbelt groups them) and the canvas's sticky note and slice, which OpenPencil's editor has
 * no tool for. Each group is one toolbar button; a flyout lists its tools.
 */
import { TOOL_SHORTCUTS, type Tool } from '@open-pencil/core'
import { formatShortcut, isShortcut } from '@open-pencil/vue/editor/commands'

export type CanvasTool =
  | Extract<
      Tool,
      | 'SELECT'
      | 'HAND'
      | 'SCALE'
      | 'FRAME'
      | 'SECTION'
      | 'RECTANGLE'
      | 'LINE'
      | 'ELLIPSE'
      | 'POLYGON'
      | 'STAR'
      | 'PEN'
      | 'PENCIL'
      | 'TEXT'
      | 'STICKY'
      | 'COMMENT'
    >
  | 'SLICE'

export interface CanvasToolGroup {
  key: CanvasTool
  flyout?: CanvasTool[]
}

/** Figma's toolbelt: Move, Frame, the shapes, Pen, Text, then the sticky note and Comment. */
export const CANVAS_TOOLS: CanvasToolGroup[] = [
  { key: 'SELECT', flyout: ['SELECT', 'HAND', 'SCALE'] },
  { key: 'FRAME', flyout: ['FRAME', 'SECTION', 'SLICE'] },
  { key: 'RECTANGLE', flyout: ['RECTANGLE', 'LINE', 'ELLIPSE', 'POLYGON', 'STAR'] },
  { key: 'PEN', flyout: ['PEN', 'PENCIL'] },
  { key: 'TEXT' },
  { key: 'STICKY' },
  { key: 'COMMENT' }
]

const CANVAS_TOOL_SET: ReadonlySet<string> = new Set(
  CANVAS_TOOLS.flatMap((tool) => tool.flyout ?? [tool.key])
)

export function isCanvasTool(tool: string): tool is CanvasTool {
  return CANVAS_TOOL_SET.has(tool)
}

/** The keys that pick them: OpenPencil's, N for a sticky note and S for a slice, as Figma's. */
export const CANVAS_TOOL_KEYS: Readonly<Partial<Record<string, CanvasTool>>> = {
  ...Object.fromEntries(
    Object.entries(TOOL_SHORTCUTS).flatMap(([key, tool]) =>
      tool && isCanvasTool(tool) ? [[key, tool]] : []
    )
  ),
  N: 'STICKY',
  S: 'SLICE'
}

/** Each tool's key as the toolbar prints it, the first key that picks it. */
export function canvasShortcutLabels(): Readonly<Record<CanvasTool, string>> {
  const labels = {} as Record<CanvasTool, string>
  for (const tool of CANVAS_TOOL_SET) labels[tool as CanvasTool] = ''
  for (const [key, tool] of Object.entries(CANVAS_TOOL_KEYS)) {
    if (tool && !labels[tool] && isShortcut(key)) labels[tool] = formatShortcut(key) ?? ''
  }
  return labels
}

/** The tool a group's button shows: the one in use, else the one last picked from it. */
export function groupTool(
  group: CanvasToolGroup,
  current: CanvasTool,
  picked: ReadonlyMap<CanvasTool, CanvasTool>
): CanvasTool {
  if (group.flyout?.includes(current)) return current
  return picked.get(group.key) ?? group.key
}

export function groupActive(group: CanvasToolGroup, current: CanvasTool): boolean {
  return group.flyout ? group.flyout.includes(current) : group.key === current
}

/** The tool a key press picks, as `Shift+P` or `R`. */
export function toolForKey(event: KeyboardEvent): CanvasTool | undefined {
  if (event.altKey || event.metaKey || event.ctrlKey || event.key.length !== 1) return undefined
  const key = event.key.toUpperCase()
  return CANVAS_TOOL_KEYS[event.shiftKey ? `Shift+${key}` : key]
}

/**
 * Tools that draw (and Comment, which places): they shield the artboards, so a press starts a
 * shape instead of selecting. Move, Hand and Scale select and drag as Move does.
 */
export function drawsShape(tool: CanvasTool): boolean {
  return tool !== 'SELECT' && tool !== 'HAND' && tool !== 'SCALE'
}

/** Tools that select what is clicked, as Move does: Scale too, which only resizes differently. */
export function selects(tool: CanvasTool): boolean {
  return tool === 'SELECT' || tool === 'SCALE'
}
