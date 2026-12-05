import { describe, expect, test } from 'bun:test'

import { mergeBrand } from '@/app/forevector/canvas/brand/merge'
import { emptyBrand } from '@/app/forevector/canvas/brand/schema'
import {
  cssDeclarations,
  tailwindName,
  tailwindNamespace
} from '@/app/forevector/canvas/brand/token/css'
import {
  evaluate,
  parseTokenSet,
  resolveTokens,
  setJSON,
  singleFileJSON,
  storeFromFiles,
  storeFromSingleFile,
  type ResolvedToken,
  type TokenStore,
  type TokenType
} from '@/app/forevector/canvas/brand/token/tokens'
import {
  addMode,
  addVariable,
  collections,
  exportCode,
  freeName,
  renameGroup,
  renameVariable,
  takenNames,
  resolveChoice,
  setValue,
  themesFor,
  variables
} from '@/app/forevector/canvas/brand/variables'

function valueOf(tokens: ResolvedToken[], name: string): unknown {
  return tokens.find((token) => token.name === name)?.value
}

/** A palette, a semantic collection with Light and Dark, and spacing built by arithmetic. */
function sample(): TokenStore {
  return storeFromFiles(
    {
      Palette: {
        color: {
          $type: 'color',
          white: { $value: '#FFFFFF' },
          ink: { $value: '#0A1220' },
          blue: { 500: { $value: '#2563EB' } }
        }
      },
      'Semantic/Light': {
        background: { $type: 'color', $value: '{color.white}' },
        text: { $type: 'color', $value: '{color.ink}' }
      },
      'Semantic/Dark': {
        background: { $type: 'color', $value: '{color.ink}' },
        text: { $type: 'color', $value: '{color.white}' }
      },
      Spacing: {
        space: {
          $type: 'dimension',
          base: { $value: '4px' },
          md: { $value: '{space.base} * 4' },
          lg: { $value: '({space.base} + 2) * 2' }
        }
      }
    },
    null,
    { tokenSetOrder: ['Palette', 'Semantic/Light', 'Semantic/Dark', 'Spacing'] }
  )
}

describe('reading tokens', () => {
  test('DTCG groups pass their $type down', () => {
    const tokens = parseTokenSet('core', { color: { $type: 'color', red: { $value: '#F00' } } })
    expect(tokens).toEqual([
      { name: 'color.red', type: 'color', value: '#F00', description: '', set: 'core' }
    ])
  })

  test("Tokens Studio's older value/type files read, with their type names mapped", () => {
    const tokens = parseTokenSet('global', {
      spacing: { sm: { value: '8', type: 'spacing', description: 'Small gap' } },
      shadow: { card: { value: { x: 0, y: 2, blur: 8, color: '#0003' }, type: 'boxShadow' } }
    })
    expect(tokens.map((token) => [token.name, token.type, token.description])).toEqual([
      ['spacing.sm', 'dimension', 'Small gap'],
      ['shadow.card', 'shadow', '']
    ])
  })

  test('a single file with sets, $themes and $metadata reads as sets and themes', () => {
    const store = storeFromSingleFile({
      core: { size: { $type: 'dimension', $value: '4px' } },
      brand: { size: { $type: 'dimension', $value: '8px' } },
      $themes: [
        { id: 'a', name: 'Brand', selectedTokenSets: { core: 'source', brand: 'enabled' } }
      ],
      $metadata: { tokenSetOrder: ['core', 'brand'] }
    })
    expect(store.sets.map((set) => set.name)).toEqual(['core', 'brand'])
    expect(store.themes[0].name).toBe('Brand')
  })

  test('a single file of plain tokens is one set', () => {
    const store = storeFromSingleFile({ primary: { $type: 'color', $value: '#000' } })
    expect(store.sets).toHaveLength(1)
    expect(store.sets[0].tokens[0].name).toBe('primary')
  })
})

describe('resolving', () => {
  test('aliases follow through to the value', () => {
    const tokens = resolveChoice(sample())
    expect(valueOf(tokens, 'background')).toBe('#FFFFFF')
    expect(tokens.find((token) => token.name === 'background')?.from).toBe('{color.white}')
  })

  test('the mode picked for a collection decides its values', () => {
    expect(valueOf(resolveChoice(sample(), { Semantic: 'Dark' }), 'background')).toBe('#0A1220')
  })

  test('arithmetic keeps the unit', () => {
    const tokens = resolveChoice(sample())
    expect(valueOf(tokens, 'space.md')).toBe('16px')
    expect(valueOf(tokens, 'space.lg')).toBe('12px')
    expect(evaluate('10 / 4')).toBe(2.5)
    expect(evaluate('-2px + 6px')).toBe('4px')
    expect(evaluate('calc(1px + 2px)')).toBe('calc(1px + 2px)')
  })

  test('a missing or circular reference says so instead of throwing', () => {
    const store = storeFromFiles(
      {
        core: {
          a: { $type: 'color', $value: '{b}' },
          b: { $type: 'color', $value: '{a}' },
          c: { $type: 'color', $value: '{nope}' }
        }
      },
      null,
      null
    )
    const tokens = resolveTokens(store)
    expect(tokens.find((token) => token.name === 'a')?.error).toContain('refers to itself')
    expect(tokens.find((token) => token.name === 'c')?.error).toContain('No token named nope')
  })

  test("Tokens Studio's color modifiers adjust the resolved color", () => {
    const modify = (type: string, value: number, color?: string) => ({
      $type: 'color',
      $value: '{base}',
      $extensions: { 'studio.tokens': { modify: { type, value, color } } }
    })
    const store = storeFromFiles(
      {
        core: {
          base: { $type: 'color', $value: '#336699' },
          faded: modify('alpha', 0.5),
          light: modify('lighten', 1),
          dark: modify('darken', 1),
          mixed: modify('mix', 0.5, '#FFFFFF')
        }
      },
      null,
      null
    )
    const tokens = resolveTokens(store)
    expect(valueOf(tokens, 'faded')).toBe('#33669980')
    expect(valueOf(tokens, 'light')).toBe('#FFFFFF')
    expect(valueOf(tokens, 'dark')).toBe('#000000')
    expect(valueOf(tokens, 'mixed')).toBe('#99B3CC')
  })

  test("a theme's source sets are referenced but not output", () => {
    const store = sample()
    const tokens = resolveTokens(store, {
      id: 't',
      name: 'Light',
      selectedTokenSets: { Palette: 'source', 'Semantic/Light': 'enabled' }
    })
    expect(tokens.map((token) => token.name).toSorted()).toEqual(['background', 'text'])
    expect(valueOf(tokens, 'text')).toBe('#0A1220')
  })

  test("a project's own value wins over a layer's, which is marked", () => {
    const org = parseTokenSet('Palette', {
      color: { $type: 'color', ink: { $value: '#111111' }, line: { $value: '#DDDDDD' } }
    })
    const store = sample()
    store.sets.unshift({ name: 'Palette', tokens: org, layer: 'Acme' })
    const tokens = resolveChoice(store)
    expect(valueOf(tokens, 'color.ink')).toBe('#0A1220')
    expect(tokens.find((token) => token.name === 'color.line')?.layer).toBe('Acme')
  })
})

describe('collections and modes', () => {
  test('sets named collection/mode are one collection with modes', () => {
    expect(collections(sample()).map((each) => [each.name, each.modes])).toEqual([
      ['Palette', ['Value']],
      ['Semantic', ['Light', 'Dark']],
      ['Spacing', ['Value']]
    ])
  })

  test('adding a mode to a one-mode collection names the first and copies its values', () => {
    const store = sample()
    const spacing = collections(store).find((each) => each.name === 'Spacing')
    if (!spacing) throw new Error('no Spacing')
    addMode(store, spacing, 'Compact')
    const after = collections(store).find((each) => each.name === 'Spacing')
    expect(after?.modes).toEqual(['Mode 1', 'Compact'])
    expect(
      variables(store, after ?? spacing).find((row) => row.name === 'space.md')?.values
    ).toEqual({
      'Mode 1': '{space.base} * 4',
      Compact: '{space.base} * 4'
    })
  })

  test('renaming a variable rewrites the aliases that point at it', () => {
    const store = sample()
    renameVariable(store, 'color.ink', 'color.night')
    expect(valueOf(resolveChoice(store), 'text')).toBe('#0A1220')
    expect(
      variables(store, collections(store)[1]).find((row) => row.name === 'text')?.values.Light
    ).toBe('{color.night}')
  })

  test('a variable renamed from a name its group shares leaves the group alone', () => {
    const store = sample()
    const semantic = collections(store)[1]
    addVariable(store, semantic, 'new-color', 'color', '#FFFFFF')
    expect(renameVariable(store, 'new-color', 'border.default')).toBe(true)
    expect(valueOf(resolveChoice(store), 'background')).toBe('#FFFFFF')
    expect(renameVariable(store, 'border.default', 'color.white')).toBe(false)
    expect(renameVariable(store, 'border.default', 'color')).toBe(false)
    expect(takenNames(store).has('color.blue')).toBe(true)
  })

  test('renaming a group moves its variables and their aliases', () => {
    const store = sample()
    renameGroup(store, 'color', 'palette')
    expect(valueOf(resolveChoice(store), 'palette.white')).toBe('#FFFFFF')
    expect(valueOf(resolveChoice(store), 'background')).toBe('#FFFFFF')
  })

  test('setting a value in a mode only changes that mode', () => {
    const store = sample()
    const semantic = collections(store)[1]
    setValue(store, semantic, 'Dark', { name: 'text', type: 'color' }, '#EEEEEE')
    expect(valueOf(resolveChoice(store, { Semantic: 'Dark' }), 'text')).toBe('#EEEEEE')
    expect(valueOf(resolveChoice(store, { Semantic: 'Light' }), 'text')).toBe('#0A1220')
  })

  test('themes for Tokens Studio: one group per collection with modes', () => {
    const themes = themesFor(sample())
    expect(themes.map((theme) => [theme.group, theme.name])).toEqual([
      ['Semantic', 'Light'],
      ['Semantic', 'Dark']
    ])
    expect(themes[1].selectedTokenSets).toEqual({
      Palette: 'source',
      'Semantic/Dark': 'enabled',
      Spacing: 'source'
    })
  })

  test('free names count up', () => {
    expect(freeName(['color', 'color-2'], 'color')).toBe('color-3')
    expect(freeName(['Mode 1'], 'Mode 2', ' ')).toBe('Mode 2')
  })
})

describe('code', () => {
  test('CSS has every variable in :root and a block per extra mode', () => {
    const css = exportCode(sample(), 'css')
    expect(css).toContain(':root {')
    expect(css).toContain('  --color-blue-500: #2563EB;')
    expect(css).toContain('  --space-md: 16px;')
    const dark = css.slice(css.indexOf('[data-semantic="dark"]'))
    expect(dark).toContain('--background: var(--color-ink);')
    expect(css).toContain('  --space-md: 16px;')
    expect(dark).not.toContain('--space-md')
  })

  test('a prefix goes on every variable', () => {
    expect(exportCode(sample(), 'css', 'fv')).toContain('--fv-color-white: #FFFFFF;')
  })

  test('Tailwind gets theme namespaces', () => {
    const tailwind = exportCode(sample(), 'tailwind')
    expect(tailwind).toContain('@theme {')
    expect(tailwind).toContain('--color-blue-500: #2563EB;')
    expect(tailwind).toContain('--spacing-md: 16px;')
    const radius: ResolvedToken = {
      name: 'radius.md',
      type: 'dimension',
      value: '8px',
      description: '',
      set: 'x'
    }
    expect(tailwindNamespace(radius)).toBe('radius')
    expect(tailwindName(radius, 'radius')).toBe('md')
  })

  test('typography splits into its parts; shadows join theirs', () => {
    const typography: ResolvedToken = {
      name: 'heading',
      type: 'typography',
      value: { fontFamily: 'Inter Display', fontWeight: 600, fontSize: '24px' },
      description: '',
      set: 'x'
    }
    expect(cssDeclarations(typography)).toEqual([
      ['--heading-font-family', '"Inter Display"'],
      ['--heading-font-weight', '600'],
      ['--heading-font-size', '24px']
    ])
    const shadow: ResolvedToken = {
      name: 'shadow.card',
      type: 'shadow',
      value: { x: 0, y: 2, blur: 8, spread: 0, color: '#0003' },
      description: '',
      set: 'x'
    }
    expect(cssDeclarations(shadow)).toEqual([['--shadow-card', '0 2px 8px 0 #0003']])
  })

  test('colors written as DTCG objects come out as CSS colors', () => {
    const token = (name: string, type: TokenType, value: unknown): ResolvedToken => ({
      name,
      type,
      value,
      description: '',
      set: 'x'
    })
    const shadow = token('shadow.card', 'shadow', {
      x: 0,
      y: 2,
      blur: 8,
      color: { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0.2 }
    })
    expect(cssDeclarations(shadow)).toEqual([
      ['--shadow-card', '0 2px 8px 0 color(srgb 0 0 0 / 0.2)']
    ])
    const border = token('border.focus', 'border', {
      width: 2,
      style: 'dashed',
      color: { colorSpace: 'display-p3', components: [1, 0, 0] }
    })
    expect(cssDeclarations(border)).toEqual([
      ['--border-focus', '2px dashed color(display-p3 1 0 0 / 1)']
    ])
    const accent = token('color.accent', 'color', {
      colorSpace: 'oklch',
      components: [0.6, 0.2, 250],
      alpha: 1
    })
    expect(cssDeclarations(accent)).toEqual([['--color-accent', 'oklch(0.6 0.2 250 / 1)']])
    const named = token('color.mark', 'color', {
      colorSpace: 'hsv',
      components: [0, 0, 0],
      hex: '#123456'
    })
    expect(cssDeclarations(named)).toEqual([['--color-mark', '#123456']])
  })

  test('JS and JSON outputs parse', () => {
    expect(exportCode(sample(), 'js')).toContain('export const modes = {')
    const json: unknown = JSON.parse(exportCode(sample(), 'json'))
    expect(json).toMatchObject({ color: { white: { $type: 'color', $value: '#FFFFFF' } } })
  })

  test('sets write back as DTCG and read the same', () => {
    const store = sample()
    const again = parseTokenSet('Spacing', JSON.parse(setJSON(store.sets[3].tokens)))
    expect(again).toEqual(store.sets[3].tokens)
    const single = storeFromSingleFile(JSON.parse(singleFileJSON(store)))
    expect(single.sets.map((set) => set.name)).toEqual(store.sets.map((set) => set.name))
  })
})

describe('layers', () => {
  test('kits merge broadest first: lists add up, the nearest single value wins', () => {
    const org = emptyBrand('Acme')
    org.colors.push({ name: 'Ink', value: '#111111', role: 'text', usage: '' })
    org.voice.banned.push('leverage')
    org.voice.locale = 'en-US'
    const project = emptyBrand('Launch')
    project.colors.push({ name: 'Ink', value: '#000000', role: 'text', usage: '' })
    project.voice.banned.push('synergy')
    const merged = mergeBrand([org, project])
    expect(merged.name).toBe('Launch')
    expect(merged.colors).toEqual([{ name: 'Ink', value: '#000000', role: 'text', usage: '' }])
    expect(merged.voice.banned).toEqual(['leverage', 'synergy'])
    expect(merged.voice.locale).toBe('en-US')
  })
})

describe('palette names', () => {
  test('colors are named by hue family and step', async () => {
    const { colorFamily } = await import('@/app/forevector/canvas/brand/token/store')
    expect(colorFamily('#FFFFFF')).toBe('white')
    expect(colorFamily('#000000')).toBe('black')
    expect(colorFamily('#2563EB')).toBe('blue.500')
    expect(colorFamily('#F3F4F6')).toBe('gray.50')
    expect(colorFamily('#DC2626')).toBe('red.500')
    expect(colorFamily('#16A34A')).toBe('green.600')
  })
})
