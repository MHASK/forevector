/*
 * Forevector: the logos of the AI systems agents are, which an agent's cursor label and editing
 * tab show in place of the agent mark. Core ships none: the app hands over the SVG source of the
 * monochrome logos it bundles (`src/app/forevector/ai/logo-art.ts`), each a few filled paths on a
 * square grid drawn in `currentColor`, and core draws them in the label's text colour.
 */

/** One filled path of a logo, in its grid's units. */
export interface AgentLogoPath {
  readonly d: string
  readonly evenOdd: boolean
  /** Its own opacity, 0 to 1, as some logos set part of themselves lighter. */
  readonly opacity: number
}

/** A logo as core draws it: its filled paths on a square grid `grid` units wide. */
export interface AgentLogoArt {
  readonly grid: number
  readonly paths: readonly AgentLogoPath[]
}

const VIEW_BOX = /viewBox="0 0 ([\d.]+) ([\d.]+)"/
const PATH = /<path\b([^>]*)>/g
const ROOT = /<svg\b[^>]*>/

function attribute(tag: string, name: string): string | undefined {
  return new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1]
}

function fraction(value: string | undefined): number {
  if (value === undefined) return 1
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 1) : 1
}

/**
 * A logo's paths from its SVG source, or null when it is not a square of plain filled paths.
 * Paths that set `fill="none"` are left out; the rest draw in one colour, as `currentColor`.
 */
export function parseAgentLogo(svg: string): AgentLogoArt | null {
  const box = VIEW_BOX.exec(svg)
  const width = Number(box?.[1])
  if (!(width > 0) || width !== Number(box?.[2])) return null
  const root = ROOT.exec(svg)?.[0] ?? ''
  const rootRule = attribute(root, 'fill-rule')
  const paths: AgentLogoPath[] = []
  for (const [, tag = ''] of svg.matchAll(PATH)) {
    const d = attribute(tag, 'd')
    if (!d || attribute(tag, 'fill') === 'none') continue
    const rule = attribute(tag, 'fill-rule') ?? rootRule
    const opacity = fraction(attribute(tag, 'opacity')) * fraction(attribute(tag, 'fill-opacity'))
    paths.push({ d, evenOdd: rule === 'evenodd', opacity })
  }
  return paths.length > 0 ? { grid: width, paths } : null
}

const logos = new Map<string, AgentLogoArt>()

/** Lets agents shown with `id` (such as `claudecode`) draw `svg`; false when it cannot be drawn. */
export function registerAgentLogo(id: string, svg: string): boolean {
  const art = parseAgentLogo(svg)
  if (art) logos.set(id, art)
  return art !== null
}

/** The logo registered as `id`, if any. */
export function agentLogoArt(id: string | null | undefined): AgentLogoArt | undefined {
  return id ? logos.get(id) : undefined
}
