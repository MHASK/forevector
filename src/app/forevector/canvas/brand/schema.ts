/**
 * A team's brand kit and design system, kept as `brand.json` beside the canvas's `canvas.json`:
 * colors, type, spacing, logos, components with their states, and the rules marketing needs for
 * language and imagery. A plain file, so every agent and CLI working in the folder (Claude Code,
 * Codex, Gemini CLI…) reads the same rules the editor checks.
 */
import * as v from 'valibot'

const textSchema = v.optional(v.string(), '')
const textsSchema = v.optional(v.array(v.string()), [])

const colorSchema = v.looseObject({
  name: v.string(),
  value: v.string(),
  /** What the color is for: primary, surface, text, success… */
  role: textSchema,
  usage: textSchema
})

const textStyleSchema = v.looseObject({
  name: v.string(),
  family: v.string(),
  weight: v.optional(v.number(), 400),
  size: v.number(),
  lineHeight: v.optional(v.number()),
  letterSpacing: v.optional(v.number()),
  usage: textSchema
})

const fontSchema = v.looseObject({
  family: v.string(),
  /** Where the font's files are: a folder or file in the project, or a URL the team hosts. */
  source: textSchema,
  license: textSchema
})

const logoSchema = v.looseObject({
  name: v.string(),
  /** The logo's file in the project folder, such as `brand/logo.svg`. */
  file: v.string(),
  background: v.optional(v.picklist(['light', 'dark', 'any']), 'any'),
  minWidth: v.optional(v.number()),
  clearSpace: v.optional(v.number())
})

const termSchema = v.looseObject({
  use: v.string(),
  avoid: v.array(v.string()),
  note: textSchema
})

const voiceSchema = v.looseObject({
  summary: textSchema,
  tone: textsSchema,
  /** BCP 47, such as `en-GB`: spelling is checked against it. */
  locale: textSchema,
  /** The school grade text should read at (Flesch–Kincaid); 0 leaves reading level unchecked. */
  readingGrade: v.optional(v.number(), 0),
  rules: textsSchema,
  terms: v.optional(v.array(termSchema), []),
  banned: textsSchema,
  examplesDo: textsSchema,
  examplesDont: textsSchema
})

const imagerySchema = v.looseObject({
  style: textSchema,
  /** Put before every image prompt an agent or model is given. */
  prompt: textSchema,
  do: textsSchema,
  dont: textsSchema,
  /** Aspect ratios pictures may have, such as `16:9`; none allows any. */
  ratios: textsSchema,
  requireAlt: v.optional(v.boolean(), true),
  /** Where pictures may come from: folders in the project or address prefixes. None allows any. */
  sources: textsSchema,
  /** Where agents save pictures they make. */
  folder: v.optional(v.string(), 'assets')
})

const componentSchema = v.looseObject({
  name: v.string(),
  description: textSchema,
  /** The states a story shows, as Storybook's: default, hover, pressed, disabled, loading… */
  states: textsSchema,
  /** The component in code, such as `src/components/Button.tsx`. */
  code: textSchema,
  /** Its Storybook story id, such as `components-button--primary`. */
  story: textSchema
})

export const AGENT_IDS = ['claude', 'codex', 'gemini'] as const
export type AgentID = (typeof AGENT_IDS)[number]

const agentsSchema = v.looseObject({
  design: v.optional(v.picklist(AGENT_IDS), 'claude'),
  images: v.optional(v.picklist(AGENT_IDS), 'codex'),
  copy: v.optional(v.picklist(AGENT_IDS), 'claude')
})

export const LAYER_LEVELS = ['org', 'team', 'project', 'campaign'] as const
export type LayerLevel = (typeof LAYER_LEVELS)[number]

/** A design system this one builds on: an organization's, a team's, a sub-brand or campaign. */
const layerSchema = v.looseObject({
  name: v.string(),
  level: v.fallback(v.picklist(LAYER_LEVELS), 'org'),
  /** Its folder: an address, or a path inside this project (a vendored or submoduled kit). */
  source: v.string()
})

export const brandSchema = v.looseObject({
  name: textSchema,
  /** Layers below this kit, broadest first: org, then team, then campaign. This kit wins. */
  extends: v.optional(v.array(layerSchema), []),
  colors: v.optional(v.array(colorSchema), []),
  textStyles: v.optional(v.array(textStyleSchema), []),
  fonts: v.optional(v.array(fontSchema), []),
  logos: v.optional(v.array(logoSchema), []),
  spacing: v.optional(v.array(v.number()), []),
  radii: v.optional(v.array(v.number()), []),
  components: v.optional(v.array(componentSchema), []),
  voice: v.optional(voiceSchema, {}),
  imagery: v.optional(imagerySchema, {}),
  agents: v.optional(agentsSchema, {})
})

export type BrandKit = v.InferOutput<typeof brandSchema>
export type BrandColor = BrandKit['colors'][number]
export type BrandTextStyle = BrandKit['textStyles'][number]
export type BrandComponent = BrandKit['components'][number]
export type BrandLayer = BrandKit['extends'][number]
export type BrandTerm = BrandKit['voice']['terms'][number]
export type TaskKind = 'design' | 'images' | 'copy'

export const BRAND_FILE = 'brand.json'

export function parseBrand(json: string): BrandKit {
  const result = v.safeParse(v.pipe(v.string(), v.parseJson(), brandSchema), json)
  if (!result.success) {
    throw new Error(`${BRAND_FILE} is not a brand kit: ${v.summarize(result.issues)}`)
  }
  return result.output
}

export function emptyBrand(name = ''): BrandKit {
  return v.parse(brandSchema, { name })
}
