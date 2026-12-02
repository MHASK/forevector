import { describe, expect, test } from 'bun:test'

import { Window } from 'happy-dom'

import { asDouble } from '@open-pencil/test-support/doubles'

import { cliCommand, shellQuote, taskPrompt } from '@/app/forevector/canvas/brand/agents'
import { GUIDE_END, GUIDE_START, guideBlock, withGuide } from '@/app/forevector/canvas/brand/guides'
import { lintBrand, parseColor, readingGrade } from '@/app/forevector/canvas/brand/lint'
import { emptyBrand, parseBrand, type BrandKit } from '@/app/forevector/canvas/brand/schema'

function kit(change?: (kit: BrandKit) => void): BrandKit {
  const brand = emptyBrand('Test brand')
  change?.(brand)
  return brand
}

/** What a POSIX shell makes of one quoted word. */
function shellWord(quoted: string): string {
  const result = Bun.spawnSync(['sh', '-c', `printf '%s' ${quoted}`])
  return result.stdout.toString()
}

describe('brand kit file', () => {
  test('fills defaults for what a hand-written file leaves out', () => {
    const brand = parseBrand('{"name":"Acme","voice":{"banned":["synergy"]}}')
    expect(brand.voice.banned).toEqual(['synergy'])
    expect(brand.colors).toEqual([])
    expect(brand.imagery.requireAlt).toBe(true)
    expect(brand.agents.images).toBe('codex')
  })

  test('rejects a file that is not a brand kit', () => {
    expect(() => parseBrand('{"colors":"red"}')).toThrow()
  })
})

describe('agent commands', () => {
  test.each(['plain', "it's quoted", 'a "b" $HOME `x` \\ ;|&', 'line\nbreak'])(
    'a shell reads %p back unchanged',
    (word) => {
      expect(shellWord(shellQuote(word))).toBe(word)
    }
  )

  test('each agent command runs its own program with the whole request as one word', () => {
    const request = "Fix it's heading"
    for (const agent of ['claude', 'codex', 'gemini'] as const) {
      const command = cliCommand(agent, request)
      const words = Bun.spawnSync(['sh', '-c', `for w in ${command}; do printf '%s\\0' "$w"; done`])
      expect(words.stdout.toString().split('\0')).toContain(request)
    }
  })

  test('image requests carry the brand’s image prompt and folder; copy requests do not', () => {
    const brand = kit((k) => {
      k.imagery.prompt = 'Soft daylight, film grain'
      k.imagery.folder = 'pictures'
    })
    const images = taskPrompt({
      kind: 'images',
      request: 'A hero',
      target: null,
      kit: brand,
      folder: null
    })
    const copy = taskPrompt({
      kind: 'copy',
      request: 'Shorter',
      target: null,
      kit: brand,
      folder: null
    })
    expect(images).toContain('Soft daylight, film grain')
    expect(images).toContain('pictures/')
    expect(copy).not.toContain('Soft daylight, film grain')
  })
})

describe('agent guides', () => {
  test('a guide block is added once and replaced in place on later writes', () => {
    const team = '# Team notes\n\nKeep this.\n'
    const first = withGuide(team, guideBlock('AGENTS.md', kit()))
    const second = withGuide(
      first,
      guideBlock(
        'AGENTS.md',
        kit((k) => k.voice.banned.push('synergy'))
      )
    )
    expect(second.startsWith(team.trimEnd())).toBe(true)
    expect(second.split(GUIDE_START)).toHaveLength(2)
    expect(second.split(GUIDE_END)).toHaveLength(2)
    expect(second).toContain('synergy')
  })

  test('the import files point at AGENTS.md rather than copying it', () => {
    expect(guideBlock('CLAUDE.md', kit())).toContain('@AGENTS.md')
    expect(guideBlock('GEMINI.md', kit())).toContain('@AGENTS.md')
  })
})

describe('colors and reading level', () => {
  test.each([
    ['#fff', [255, 255, 255]],
    ['#0A1220', [10, 18, 32]],
    ['#0A12201A', [10, 18, 32]],
    ['rgb(1, 2, 3)', [1, 2, 3]],
    ['rgba(1 2 3 / 0.5)', [1, 2, 3]]
  ] as const)('reads %p', (value, rgb) => {
    expect(parseColor(value)).toEqual([...rgb])
  })

  test('a fully transparent color is no color', () => {
    expect(parseColor('rgba(0, 0, 0, 0)')).toBeNull()
  })

  test('short text has no reading level; dense text reads higher than plain text', () => {
    expect(readingGrade('Too short to tell.')).toBeNull()
    const plain =
      'We help you plan your day. You pick a task. We show you the next step. You do it. Then you rest a bit and go on to the next one.'
    const dense =
      'Comprehensive institutional evaluation methodologies necessitate considerable organizational commitment, particularly regarding interdisciplinary collaboration, longitudinal documentation, and systematic accountability infrastructure throughout implementation.'
    expect(readingGrade(dense) ?? 0).toBeGreaterThan(readingGrade(plain) ?? 0)
  })
})

describe('brand checks', () => {
  function board(html: string) {
    const window = new Window()
    window.document.body.innerHTML = html
    return { name: 'a.dc.html', title: 'A', body: asDouble<HTMLElement>(window.document.body) }
  }

  test('finds banned words, avoided terms and spelling for the locale', () => {
    const brand = kit((k) => {
      k.voice.banned = ['synergy']
      k.voice.terms = [{ use: 'chapter', avoid: ['topic'], note: '' }]
      k.voice.locale = 'en-GB'
    })
    const findings = lintBrand(
      brand,
      [board('<h1>Synergy for every topic</h1><p>Pick a color</p>')],
      []
    )
    expect(findings.map((finding) => [finding.kind, finding.severity, finding.suggestion])).toEqual(
      [
        ['language', 'error', undefined],
        ['language', 'warning', 'chapter'],
        ['language', 'warning', 'colour']
      ]
    )
  })

  test('words inside longer words are not flagged', () => {
    const brand = kit((k) => (k.voice.banned = ['art']))
    expect(lintBrand(brand, [board('<p>Start the party</p>')], [])).toEqual([])
  })

  test('pictures need alt text and an allowed source', () => {
    const brand = kit((k) => (k.imagery.sources = ['assets/']))
    const findings = lintBrand(
      brand,
      [board('<img src="assets/a.png" alt="A"><img src="https://stock.example/b.jpg">')],
      []
    )
    expect(findings.map((finding) => [finding.kind, finding.severity])).toEqual([
      ['imagery', 'error'],
      ['imagery', 'warning']
    ])
  })

  test('component states without an artboard are listed', () => {
    const brand = kit((k) =>
      k.components.push({
        name: 'Button',
        description: '',
        states: ['default', 'hover', 'disabled'],
        code: '',
        story: ''
      })
    )
    const findings = lintBrand(brand, [], [{ component: 'Button', state: 'default' }])
    expect(findings).toHaveLength(2)
    expect(findings.every((finding) => finding.kind === 'component')).toBe(true)
  })
})
