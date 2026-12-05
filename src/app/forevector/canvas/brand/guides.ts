/**
 * The brand guide every agent reads on its own: written into the project folder as a block in
 * `AGENTS.md` (which Codex and most agents read), with `CLAUDE.md` and `GEMINI.md` importing it, so
 * Claude Code and Gemini CLI start each session knowing the brand. Only the block between the
 * markers is ours; anything else a team wrote in those files stays.
 */
import { type BrandKit } from './schema'
import { cssVariable } from './token/css'
import { type ResolvedToken } from './token/tokens'

export const GUIDE_START = '<!-- forevector:brand-guide:start -->'
export const GUIDE_END = '<!-- forevector:brand-guide:end -->'

/** Files the guide goes in, and what each holds: the guide itself, or an import of it. */
export const GUIDE_FILES = {
  'AGENTS.md': 'guide',
  'CLAUDE.md': 'import',
  'GEMINI.md': 'import'
} as const
export type GuideFile = keyof typeof GUIDE_FILES

/** Adds each item, as `push(...items)` would without its limit on long lists. */
function append(lines: string[], items: string[]): void {
  for (const item of items) lines.push(item)
}

function bullets(items: string[]): string[] {
  return items.map((item) => `- ${item}`)
}

function section(title: string, body: string[]): string[] {
  return body.length > 0 ? [`## ${title}`, '', ...body, ''] : []
}

function colorLines(kit: BrandKit): string[] {
  return kit.colors.map((color) => {
    const role = color.role ? ` (${color.role})` : ''
    const usage = color.usage ? `: ${color.usage}` : ''
    return `- \`${color.value}\` ${color.name}${role}${usage}`
  })
}

function typeLines(kit: BrandKit): string[] {
  const styles = kit.textStyles.map((style) => {
    const line = style.lineHeight ? `/${style.lineHeight}` : ''
    const usage = style.usage ? `: ${style.usage}` : ''
    return `- ${style.name}: ${style.family} ${style.weight}, ${style.size}px${line}${usage}`
  })
  const fonts = kit.fonts.map((font) => {
    const source = font.source ? ` from \`${font.source}\`` : ''
    return `- Font ${font.family}${source}`
  })
  return [...styles, ...fonts]
}

function voiceLines(kit: BrandKit): string[] {
  const { voice } = kit
  const lines: string[] = []
  if (voice.summary) lines.push(voice.summary, '')
  if (voice.tone.length > 0) lines.push(`Tone: ${voice.tone.join(', ')}.`)
  if (voice.locale) lines.push(`Language: ${voice.locale}; use its spelling.`)
  if (voice.readingGrade > 0)
    lines.push(`Reading level: school grade ${voice.readingGrade} or below.`)
  append(lines, bullets(voice.rules))
  for (const term of voice.terms) {
    const note = term.note ? ` (${term.note})` : ''
    lines.push(`- Say “${term.use}”, never ${term.avoid.map((w) => `“${w}”`).join(' or ')}${note}.`)
  }
  if (voice.banned.length > 0)
    lines.push(`- Never write: ${voice.banned.map((w) => `“${w}”`).join(', ')}.`)
  append(
    lines,
    voice.examplesDo.map((example) => `- Do: ${example}`)
  )
  append(
    lines,
    voice.examplesDont.map((example) => `- Don't: ${example}`)
  )
  return lines
}

function imageryLines(kit: BrandKit): string[] {
  const { imagery } = kit
  const lines: string[] = []
  if (imagery.style) lines.push(imagery.style, '')
  if (imagery.prompt) lines.push(`Start every image-generation prompt with: “${imagery.prompt}”`)
  append(
    lines,
    imagery.do.map((item) => `- Do: ${item}`)
  )
  append(
    lines,
    imagery.dont.map((item) => `- Don't: ${item}`)
  )
  if (imagery.ratios.length > 0) lines.push(`- Aspect ratios: ${imagery.ratios.join(', ')}.`)
  if (imagery.sources.length > 0)
    lines.push(`- Only use pictures from: ${imagery.sources.join(', ')}.`)
  lines.push(`- Save generated pictures in \`${imagery.folder}/\`.`)
  if (imagery.requireAlt) lines.push('- Every `<img>` needs alt text saying what it shows.')
  return lines
}

function componentLines(kit: BrandKit): string[] {
  return kit.components.map((component) => {
    const states = component.states.length > 0 ? ` States: ${component.states.join(', ')}.` : ''
    const code = component.code ? ` Code: \`${component.code}\`.` : ''
    const story = component.story ? ` Story: \`${component.story}\`.` : ''
    const about = component.description ? ` ${component.description}` : ''
    return `- **${component.name}**.${about}${states}${code}${story}`
  })
}

const CANVAS_FORMAT = [
  '- `canvas.json` lists artboards (`boards`), their place and size, and pages.',
  '- Each artboard is one self-contained HTML file (`*.dc.html`). Edit it in place; the canvas shows saved changes within seconds.',
  '- An artboard that shows one state of a component sets `"component"` and `"state"` on its entry in `canvas.json`, as a Storybook story does: one artboard per state.',
  '- `brand.json` is the source of truth for the brand. Do not change it unless asked.'
]

/** The guide's text, from the brand kit as it is now. */
export function brandGuide(kit: BrandKit, variables: ResolvedToken[] = []): string {
  const name = kit.name || 'This project'
  return [
    GUIDE_START,
    `# ${name}: brand and design system`,
    '',
    'Written by Onnich from `brand.json`; edit the brand there and this block is rewritten. Every agent working in this folder follows it.',
    '',
    ...section('Design variables', variableLines(variables)),
    ...section('Colors', colorLines(kit)),
    ...section('Type', typeLines(kit)),
    ...section('Spacing and radii', [
      ...(kit.spacing.length > 0 ? [`- Spacing scale: ${kit.spacing.join(', ')} px.`] : []),
      ...(kit.radii.length > 0 ? [`- Corner radii: ${kit.radii.join(', ')} px.`] : [])
    ]),
    ...section(
      'Logos',
      kit.logos.map((logo) => `- ${logo.name}: \`${logo.file}\`, on ${logo.background} backgrounds`)
    ),
    ...section('Components', componentLines(kit)),
    ...section('Voice and language', voiceLines(kit)),
    ...section('Imagery', imageryLines(kit)),
    ...section('Canvas files', CANVAS_FORMAT),
    GUIDE_END
  ].join('\n')
}

/** What a file that imports the guide holds: Claude Code and Gemini CLI both read `@path` imports. */
const IMPORT_BLOCK = [GUIDE_START, 'Brand and design system: @AGENTS.md', GUIDE_END].join('\n')

/** The file with our block in it: put in place of the old one, or added to the end. */
export function withGuide(existing: string | null, block: string): string {
  if (!existing?.trim()) return `${block}\n`
  const start = existing.indexOf(GUIDE_START)
  const end = existing.indexOf(GUIDE_END)
  if (start === -1 || end === -1 || end < start) return `${existing.trimEnd()}\n\n${block}\n`
  return `${existing.slice(0, start)}${block}${existing.slice(end + GUIDE_END.length)}`
}

export function guideBlock(
  file: GuideFile,
  kit: BrandKit,
  variables: ResolvedToken[] = []
): string {
  return GUIDE_FILES[file] === 'guide' ? brandGuide(kit, variables) : IMPORT_BLOCK
}

/** A token's value as text: JSON for an object, a list or null, and the value itself otherwise. */
function valueText(value: unknown): string {
  switch (typeof value) {
    case 'object':
      return JSON.stringify(value)
    case 'string':
      return value
    default:
      return String(value)
  }
}

/** The design variables as agents should use them: CSS variables from the built file. */
function variableLines(variables: ResolvedToken[]): string[] {
  if (variables.length === 0) return []
  const lines = [
    'Link `tokens/build/tokens.css` in each artboard’s head and use these variables instead of raw values. Modes switch with `data-<collection>="<mode>"` on an ancestor, such as `data-semantic="dark"`.',
    ''
  ]
  for (const token of variables.slice(0, 300)) {
    if (token.error) continue
    lines.push(`- \`var(${cssVariable(token.name)})\` = ${valueText(token.value)} (${token.type})`)
  }
  return lines
}
