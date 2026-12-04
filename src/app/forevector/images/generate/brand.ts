/**
 * Forevector: the brand kit's imagery guidance in every picture asked for, as the brand guide
 * tells agents to apply it (`canvas/brand/guides.ts`): the prompt starts with the brand's own
 * words, and its style and what to do and avoid follow; the picture takes one of its ratios.
 */
import { compact, minBy, uniq } from 'es-toolkit'

import { imageAspectRatio, nearestImageAspect, type ImageAspect } from '@open-pencil/core/tools'

import type { BrandKit } from '@/app/forevector/canvas/brand/schema'

export type BrandImagery = Pick<BrandKit['imagery'], 'prompt' | 'style' | 'do' | 'dont' | 'ratios'>

const RATIO = /^\s*(\d+(?:\.\d+)?)\s*[:/x×]\s*(\d+(?:\.\d+)?)\s*$/i

/** The brand's ratios as the shapes the services make, nearest first, in the brand's order. */
export function brandImageAspects(imagery: BrandImagery | null | undefined): ImageAspect[] {
  const aspects = (imagery?.ratios ?? []).flatMap((ratio) => {
    const match = RATIO.exec(ratio)
    const width = Number(match?.[1])
    const height = Number(match?.[2])
    return width > 0 && height > 0 ? [nearestImageAspect(width, height)] : []
  })
  return uniq(aspects)
}

/** `aspect`, or the brand's ratio nearest it when the brand allows only some. */
export function brandAspect(
  aspect: ImageAspect,
  imagery: BrandImagery | null | undefined
): ImageAspect {
  const allowed = brandImageAspects(imagery)
  if (allowed.length === 0 || allowed.includes(aspect)) return aspect
  const ratio = imageAspectRatio(aspect)
  return (
    minBy(allowed, (candidate) => Math.abs(Math.log(imageAspectRatio(candidate) / ratio))) ?? aspect
  )
}

/**
 * The prompt a service is sent: the brand's opening words and what was asked, then each line of
 * the brand's style, dos, and don'ts that still fits in `maxLength`, so a short limit drops the
 * guidance before it cuts into what was asked.
 */
export function brandImagePrompt(
  prompt: string,
  imagery: BrandImagery | null | undefined,
  maxLength: number
): string {
  const asked = compact([imagery?.prompt.trim(), prompt.trim()]).join(' ')
  const guidance = compact([
    imagery?.style.trim() ? `Style: ${imagery.style.trim()}` : null,
    imagery?.do.length ? `Do: ${imagery.do.join('; ')}` : null,
    imagery?.dont.length ? `Avoid: ${imagery.dont.join('; ')}` : null
  ])
  let text = asked
  for (const line of guidance) {
    if (text.length + 1 + line.length > maxLength) break
    text = `${text}\n${line}`
  }
  return text.slice(0, maxLength)
}

/** Whether the brand kit says anything about pictures that a prompt would carry. */
export function hasImageryGuidance(imagery: BrandImagery | null | undefined): boolean {
  return Boolean(
    imagery?.prompt.trim() ||
    imagery?.style.trim() ||
    imagery?.do.length ||
    imagery?.dont.length ||
    imagery?.ratios.length
  )
}
