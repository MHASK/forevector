/**
 * What the canvas's Properties tab shows for an element, read from the live page: one reader per
 * section, so each control has the value the browser actually uses.
 */
import { compact } from 'es-toolkit'

import {
  computed as computedStyle,
  cssColorToHex,
  familyName,
  hasText,
  layerKind,
  positionMode,
  pxValue,
  sizeMode
} from './inspect'

export type TextAlign = 'left' | 'center' | 'right' | 'justify'
export type LayoutKind = 'stack' | 'grid' | 'none'

const TEXT_ALIGNS = new Set<string>(['left', 'center', 'right', 'justify'])

/** A length as the field shows it: `normal` stays a word, anything else its px number. */
function lengthOrNormal(written: string, used: string): string {
  if (written) return written
  return used === 'normal' ? 'normal' : pxValue(used)
}

/** The nearest background behind an element, its own included; text is measured against it. */
function backdrop(element: Element): string {
  for (let at: Element | null = element; at; at = at.parentElement) {
    const hex = cssColorToHex(computedStyle(at).backgroundColor)
    if (hex) return hex
  }
  return '#FFFFFF'
}

function sameOrEmpty(values: string[]): string {
  return values.every((value) => value === values[0]) ? pxValue(values[0] ?? '') : ''
}

function readText(element: HTMLElement, style: CSSStyleDeclaration) {
  const decoration = style.textDecorationLine
  return {
    text: hasText(element),
    family: familyName(style.fontFamily),
    weight: style.fontWeight,
    size: pxValue(style.fontSize),
    lineHeight: lengthOrNormal(element.style.lineHeight, style.lineHeight),
    letterSpacing: lengthOrNormal(element.style.letterSpacing, style.letterSpacing),
    color: cssColorToHex(style.color),
    against: backdrop(element),
    underline: decoration.includes('underline'),
    strike: decoration.includes('line-through'),
    textAlign: (TEXT_ALIGNS.has(style.textAlign) ? style.textAlign : 'left') as TextAlign
  }
}

function readSize(element: HTMLElement, style: CSSStyleDeclaration) {
  const box = element.getBoundingClientRect()
  const parent = element.parentElement ? computedStyle(element.parentElement) : null
  return {
    width: String(Math.round(box.width * 100) / 100),
    height: String(Math.round(box.height * 100) / 100),
    widthMode: sizeMode(element, 'width'),
    heightMode: sizeMode(element, 'height'),
    position: positionMode(element),
    parentFlex: parent?.display.includes('flex') ?? false,
    parentGrid: parent?.display.includes('grid') ?? false,
    parentRow: parent?.flexDirection.startsWith('row') ?? false,
    grow: style.flexGrow,
    columnSpan: /span\s+(\d+)/.exec(style.gridColumnEnd)?.[1] ?? '1',
    rowSpan: /span\s+(\d+)/.exec(style.gridRowEnd)?.[1] ?? '1'
  }
}

function layoutKind(display: string): LayoutKind {
  if (display.includes('flex')) return 'stack'
  if (display.includes('grid')) return 'grid'
  return 'none'
}

function readLayout(style: CSSStyleDeclaration) {
  const paddings = [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]
  return {
    layout: layoutKind(style.display),
    direction: style.flexDirection.startsWith('column') ? 'column' : 'row',
    wrap: style.flexWrap === 'wrap',
    justify: style.justifyContent,
    items: style.alignItems,
    columns: String(compact(style.gridTemplateColumns.split(' ')).length || 1),
    gap: pxValue(style.rowGap === 'normal' ? '0px' : style.rowGap),
    padding: sameOrEmpty(paddings),
    paddings: paddings.map(pxValue)
  }
}

/** Solid, dashed or dotted, from an SVG's dash pattern: a dot is a dash of no length. */
function dashStyle(dasharray: string): string {
  if (!dasharray || dasharray === 'none') return 'solid'
  return Number.parseFloat(dasharray) === 0 ? 'dotted' : 'dashed'
}

/** An SVG's stroke, which its shapes inherit: a drawn polygon's, star's or path's line. */
function readSVGStroke(style: CSSStyleDeclaration) {
  return {
    color: cssColorToHex(style.stroke),
    width: pxValue(style.strokeWidth),
    style: dashStyle(style.strokeDasharray)
  }
}

function readAppearance(element: HTMLElement, style: CSSStyleDeclaration) {
  const bordered = Number.parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== 'none'
  return {
    fill: cssColorToHex(style.backgroundColor),
    /** An SVG's paint, which its shapes inherit: a drawn polygon's, star's or path's fill. */
    svgFill: element.localName === 'svg' ? cssColorToHex(style.fill) : null,
    svgStroke: element.localName === 'svg' ? readSVGStroke(style) : null,
    opacity: String(Math.round(Number.parseFloat(style.opacity) * 100)),
    radius: sameOrEmpty([
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius
    ]),
    borderStyle: bordered ? style.borderTopStyle : 'none',
    borderWidth: pxValue(style.borderTopWidth),
    borderColor: cssColorToHex(style.borderTopColor),
    shadow: style.boxShadow === 'none' ? '' : element.style.boxShadow || style.boxShadow
  }
}

/** Where the element sits in its parent, and how it is turned and clipped, as Figma's panel shows. */
function readPlace(element: HTMLElement, style: CSSStyleDeclaration) {
  const box = element.getBoundingClientRect()
  const parent = element.parentElement
  const origin =
    parent && parent.localName !== 'body' && parent.localName !== 'html'
      ? parent.getBoundingClientRect()
      : { x: 0, y: 0 }
  const rotate = Number.parseFloat(style.rotate)
  return {
    kind: layerKind(element),
    x: String(Math.round((box.x - origin.x) * 100) / 100),
    y: String(Math.round((box.y - origin.y) * 100) / 100),
    rotation: String(Number.isFinite(rotate) ? rotate : 0),
    clip: style.overflow !== 'visible',
    hidden: element.hasAttribute('data-fv-display')
  }
}

function readAdvanced(element: HTMLElement) {
  return {
    tag: element.localName,
    href: element.localName === 'a' ? (element.getAttribute('href') ?? '') : '',
    classes: element.getAttribute('class') ?? '',
    id: element.id,
    cssText: element.style.cssText
  }
}

export function readElement(element: HTMLElement) {
  const style = computedStyle(element)
  return {
    ...readText(element, style),
    ...readSize(element, style),
    ...readLayout(style),
    ...readAppearance(element, style),
    ...readPlace(element, style),
    ...readAdvanced(element)
  }
}

export type ElementReading = ReturnType<typeof readElement>
