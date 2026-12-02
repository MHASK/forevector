/**
 * Brand kits merged across layers, broadest first (org, team, campaign, then the project): lists
 * add up, named items and single values come from the nearest layer that sets them.
 */
import { uniq } from 'es-toolkit'

import { emptyBrand, type BrandKit } from './schema'

function byName<T extends { name: string }>(...lists: T[][]): T[] {
  const merged = new Map<string, T>()
  for (const list of lists) for (const item of list) merged.set(item.name, item)
  return [...merged.values()]
}

function union(...lists: string[][]): string[] {
  return uniq(lists.flat())
}

/** Kits merged broadest first: lists add up, single values come from the nearest layer that sets them. */
export function mergeBrand(kits: BrandKit[]): BrandKit {
  const [first = emptyBrand(), ...rest] = kits
  return rest.reduce<BrandKit>((below, kit) => {
    const near = <T>(value: T, fallback: T) => (value === '' || value === 0 ? fallback : value)
    return {
      ...below,
      ...kit,
      name: near(kit.name, below.name),
      colors: byName(below.colors, kit.colors),
      textStyles: byName(below.textStyles, kit.textStyles),
      fonts: [
        ...new Map([...below.fonts, ...kit.fonts].map((font) => [font.family, font])).values()
      ],
      logos: byName(below.logos, kit.logos),
      components: byName(below.components, kit.components),
      spacing: kit.spacing.length > 0 ? kit.spacing : below.spacing,
      radii: kit.radii.length > 0 ? kit.radii : below.radii,
      voice: {
        ...below.voice,
        ...kit.voice,
        summary: near(kit.voice.summary, below.voice.summary),
        locale: near(kit.voice.locale, below.voice.locale),
        readingGrade: near(kit.voice.readingGrade, below.voice.readingGrade),
        tone: union(below.voice.tone, kit.voice.tone),
        rules: union(below.voice.rules, kit.voice.rules),
        banned: union(below.voice.banned, kit.voice.banned),
        examplesDo: union(below.voice.examplesDo, kit.voice.examplesDo),
        examplesDont: union(below.voice.examplesDont, kit.voice.examplesDont),
        terms: [
          ...new Map([...below.voice.terms, ...kit.voice.terms].map((t) => [t.use, t])).values()
        ]
      },
      imagery: {
        ...below.imagery,
        ...kit.imagery,
        style: near(kit.imagery.style, below.imagery.style),
        prompt: near(kit.imagery.prompt, below.imagery.prompt),
        do: union(below.imagery.do, kit.imagery.do),
        dont: union(below.imagery.dont, kit.imagery.dont),
        ratios: kit.imagery.ratios.length > 0 ? kit.imagery.ratios : below.imagery.ratios,
        sources: union(below.imagery.sources, kit.imagery.sources),
        requireAlt: below.imagery.requireAlt || kit.imagery.requireAlt
      },
      extends: kit.extends
    }
  }, first)
}
