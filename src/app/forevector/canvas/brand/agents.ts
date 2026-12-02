/**
 * Which agent does what, and what it is told. People mix agents and models (one CLI makes the
 * pictures, another lays out the page, a third writes the copy), so every request carries the
 * brand's rules and says where in the project the work goes. Each agent runs in the project
 * folder, headless, allowed to edit files there and nothing more.
 */
import { type AgentID, type BrandKit, type TaskKind } from './schema'

export interface AgentInfo {
  id: AgentID
  /** The CLI's own name, as its maker writes it: text only, never its logo. */
  name: string
  program: string
  /** Arguments for one headless run that may edit files in the folder it runs in. */
  args: (prompt: string) => string[]
}

export const AGENTS: Record<AgentID, AgentInfo> = {
  claude: {
    id: 'claude',
    name: 'Claude Code',
    program: 'claude',
    args: (prompt) => ['-p', '--permission-mode', 'acceptEdits', prompt]
  },
  codex: {
    id: 'codex',
    name: 'Codex',
    program: 'codex',
    args: (prompt) => ['exec', '--sandbox', 'workspace-write', '--skip-git-repo-check', prompt]
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini CLI',
    program: 'gemini',
    args: (prompt) => ['--approval-mode', 'auto_edit', '-p', prompt]
  }
}

export const TASK_KINDS: TaskKind[] = ['design', 'images', 'copy']

export const TASK_LABELS: Record<TaskKind, string> = {
  design: 'Design',
  images: 'Image',
  copy: 'Copy'
}

/** A word in single quotes for a POSIX shell, so a request pastes into a terminal as written. */
export function shellQuote(word: string): string {
  if (/^[\w@%+=:,./-]+$/.test(word)) return word
  return `'${word.replaceAll("'", `'\\''`)}'`
}

export function cliCommand(agent: AgentID, prompt: string): string {
  const info = AGENTS[agent]
  return [info.program, ...info.args(prompt)].map(shellQuote).join(' ')
}

export interface TaskTarget {
  board: string
  title: string
  element: { name: string; path: string; html: string } | null
}

function listLine(label: string, items: string[]): string | null {
  return items.length > 0 ? `${label}: ${items.join(', ')}` : null
}

/** The brand's rules for a task, short enough to sit in every request. */
export function brandBrief(kit: BrandKit, kind: TaskKind, variables = 0): string[] {
  const lines: (string | null)[] = []
  const name = kit.name || 'the brand'
  lines.push(`Follow ${name}'s brand kit in brand.json and the guide in AGENTS.md.`)
  if (kind === 'design') {
    lines.push(
      variables > 0
        ? `Link tokens/build/tokens.css and use its ${variables} CSS variables (listed in AGENTS.md) instead of raw colors, sizes and fonts.`
        : null,
      listLine(
        'Colors',
        kit.colors.map((color) => `${color.name} ${color.value}`)
      ),
      listLine(
        'Text styles',
        kit.textStyles.map((style) => `${style.name} ${style.family} ${style.size}/${style.weight}`)
      ),
      listLine('Spacing scale (px)', kit.spacing.map(String)),
      listLine('Radii (px)', kit.radii.map(String))
    )
  }
  if (kind === 'images') {
    const { imagery } = kit
    lines.push(
      imagery.style ? `Image style: ${imagery.style}` : null,
      imagery.prompt ? `Begin every image prompt with: ${imagery.prompt}` : null,
      listLine('Do', imagery.do),
      listLine("Don't", imagery.dont),
      listLine('Allowed aspect ratios', imagery.ratios),
      `Save pictures in ${imagery.folder}/ inside the project folder.`,
      imagery.requireAlt ? 'Give every picture you place alt text that says what it shows.' : null
    )
  }
  if (kind === 'copy' || kind === 'design') {
    const { voice } = kit
    lines.push(
      voice.summary ? `Voice: ${voice.summary}` : null,
      listLine('Tone', voice.tone),
      voice.locale ? `Write in ${voice.locale}, with its spelling.` : null,
      voice.readingGrade > 0 ? `Keep text at or below school grade ${voice.readingGrade}.` : null,
      listLine(
        'Terms',
        voice.terms.map(
          (term) => `say “${term.use}”, not ${term.avoid.map((w) => `“${w}”`).join('/')}`
        )
      ),
      listLine('Never write', voice.banned)
    )
    for (const rule of voice.rules) lines.push(`Rule: ${rule}`)
  }
  return lines.filter((line): line is string => line !== null)
}

const TASK_INTENT: Record<TaskKind, string> = {
  design:
    'Edit the artboard files (.dc.html) in place. Keep each artboard one self-contained HTML page; use the brand colors, text styles and spacing; do not add new artboards unless asked, and if you do, list them in canvas.json.',
  images:
    'Make the picture(s) described, save them in the folder named below, and, if an artboard is named, place them there with an <img> whose src is the file’s relative path.',
  copy: 'Rewrite only the text named. Keep the markup and styling as they are.'
}

/** The whole request one agent gets: what to do, where, and the brand's rules for it. */
export function taskPrompt(options: {
  kind: TaskKind
  request: string
  target: TaskTarget | null
  kit: BrandKit | null
  folder: string | null
  /** How many design variables the project has, which design work should use. */
  variables?: number
}): string {
  const { kind, request, target, kit, folder, variables = 0 } = options
  const lines = [request.trim(), '', TASK_INTENT[kind]]
  if (target) {
    lines.push('', `Artboard: ${target.board} (“${target.title}”)`)
    if (target.element) {
      lines.push(
        `Element: ${target.element.name}`,
        `Selector: ${target.element.path}`,
        'Markup:',
        target.element.html
      )
    }
  }
  if (kit) {
    lines.push('')
    for (const line of brandBrief(kit, kind, variables)) lines.push(line)
  }
  if (folder) lines.push('', `Project folder: ${folder} (canvas.json + one .dc.html per artboard)`)
  return lines.join('\n')
}
