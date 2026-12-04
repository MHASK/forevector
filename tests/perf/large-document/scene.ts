/**
 * A large, deterministic design document for load and navigation benchmarks: several pages of
 * product screens with deep nesting, auto layout, text in nine font families (some installed
 * nowhere), vectors, images, shadows and blurs, and components with many instances. It is built
 * with the scene graph only, so it runs the same under Bun and in the page.
 */
import { SceneGraph, type Fill, type SceneNode } from '@open-pencil/scene-graph'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { parseSVGPath } from '@open-pencil/scene-graph/parse-path'

import {
  autoLayout,
  blur,
  createRandom,
  type Family,
  ICON_PATHS,
  innerShadow,
  type Random,
  shadow,
  solid,
  WORDS
} from './parts'

export { LARGE_DOCUMENT_FONTS } from './parts'

export interface LargeDocumentOptions {
  /** Pages of screens, besides the components page. */
  pages?: number
  /** Screens on each page. */
  screensPerPage?: number
  /** Encodes one generated picture as PNG; without it images are left out. */
  encodeImage?: (index: number) => Uint8Array
  /** How many distinct pictures the document holds. */
  imageCount?: number
}

export interface LargeDocumentStats {
  layers: number
  texts: number
  instances: number
  vectors: number
  images: number
  effects: number
  maxDepth: number
  pages: number
}

class Builder {
  readonly graph = new SceneGraph()
  readonly random: Random
  readonly imageHashes: string[] = []
  readonly components: Record<'button' | 'nav' | 'card' | 'avatar', string> = {
    button: '',
    nav: '',
    card: '',
    avatar: ''
  }

  constructor(seed: number) {
    this.random = createRandom(seed)
  }

  words(count: number): string {
    const words = Array.from({ length: count }, () => this.random.pick(WORDS))
    const sentence = words.join(' ')
    return sentence.charAt(0).toUpperCase() + sentence.slice(1)
  }

  node(type: SceneNode['type'], parentId: string, props: Partial<SceneNode> = {}): SceneNode {
    return this.graph.createNode(type, parentId, props)
  }

  text(
    parentId: string,
    content: string,
    family: Family,
    size: number,
    weight = 400,
    props: Partial<SceneNode> = {}
  ): SceneNode {
    return this.node('TEXT', parentId, {
      name: content.slice(0, 24),
      text: content,
      fontFamily: family,
      fontSize: size,
      fontWeight: weight,
      lineHeight: { value: Math.round(size * 1.4), unit: 'PIXELS' },
      textAutoResize: 'WIDTH_AND_HEIGHT',
      fills: [solid(0.09, 0.1, 0.13)],
      width: content.length * size * 0.55,
      height: size * 1.4,
      ...props
    })
  }

  icon(parentId: string, size = 24, color: Fill = solid(0.3, 0.35, 0.45)): SceneNode {
    const frame = this.node('FRAME', parentId, {
      name: 'Icon',
      width: size,
      height: size,
      fills: [],
      clipsContent: false
    })
    for (let index = 0; index < 4; index++) {
      const path = this.random.pick(ICON_PATHS)
      this.node('VECTOR', frame.id, {
        name: 'Path',
        x: index % 2,
        y: index % 2,
        width: size - 2,
        height: size - 2,
        vectorNetwork: parseSVGPath(path),
        fills: index === 0 ? [color] : [],
        strokes:
          index === 0
            ? []
            : [
                {
                  ...color,
                  weight: 1.5,
                  align: 'CENTER'
                }
              ]
      })
    }
    return frame
  }

  imageFill(index: number): Fill[] {
    if (this.imageHashes.length === 0) return [solid(0.75, 0.8, 0.9)]
    return [
      {
        type: 'IMAGE',
        color: { r: 0, g: 0, b: 0, a: 1 },
        opacity: 1,
        visible: true,
        blendMode: 'NORMAL',
        imageHash: this.imageHashes[index % this.imageHashes.length],
        imageScaleMode: 'FILL'
      }
    ]
  }

  buildComponents(pageId: string): void {
    const board = this.node('FRAME', pageId, {
      name: 'Components',
      ...autoLayout('HORIZONTAL', 48, 48),
      fills: [solid(0.97, 0.97, 0.98)]
    })

    const button = this.node('COMPONENT', board.id, {
      name: 'Button',
      ...autoLayout('HORIZONTAL', 8, 12, {
        paddingLeft: 20,
        paddingRight: 20,
        counterAxisAlign: 'CENTER',
        cornerRadius: 10,
        fills: [solid(0.27, 0.36, 0.98)],
        effects: [innerShadow(), shadow(1, 2, 0.2)]
      })
    })
    this.text(button.id, 'Get started', 'Inter', 15, 600, { fills: [solid(1, 1, 1)] })
    this.icon(button.id, 16, solid(1, 1, 1))
    this.components.button = button.id

    const nav = this.node('COMPONENT', board.id, {
      name: 'Nav item',
      ...autoLayout('HORIZONTAL', 6, 6, { counterAxisAlign: 'CENTER' })
    })
    this.icon(nav.id, 18)
    this.text(nav.id, 'Overview', 'Inter', 14, 500)
    this.components.nav = nav.id

    const avatar = this.node('COMPONENT', board.id, {
      name: 'Avatar',
      width: 36,
      height: 36,
      fills: []
    })
    this.node('ELLIPSE', avatar.id, {
      name: 'Photo',
      width: 36,
      height: 36,
      fills: this.imageFill(3),
      strokes: [{ ...solid(1, 1, 1), weight: 2, align: 'INSIDE' }]
    })
    this.components.avatar = avatar.id

    const card = this.node('COMPONENT', board.id, {
      name: 'Card',
      ...autoLayout('VERTICAL', 0, 0, {
        counterAxisSizing: 'FIXED',
        width: 312,
        cornerRadius: 16,
        clipsContent: true,
        fills: [solid(1, 1, 1)],
        strokes: [{ ...solid(0.88, 0.9, 0.93), weight: 1, align: 'INSIDE' }],
        effects: [shadow(2, 6, 0.08), shadow(12, 32, 0.12)]
      })
    })
    this.node('RECTANGLE', card.id, {
      name: 'Cover',
      width: 312,
      height: 176,
      layoutAlignSelf: 'STRETCH',
      fills: this.imageFill(1)
    })
    const body = this.node('FRAME', card.id, {
      name: 'Body',
      ...autoLayout('VERTICAL', 10, 20, { layoutAlignSelf: 'STRETCH', counterAxisSizing: 'FIXED' })
    })
    this.text(body.id, 'Quarterly review board', 'Graphik', 18, 500)
    this.text(body.id, this.words(22), 'Roboto', 14, 400, {
      textAutoResize: 'HEIGHT',
      layoutAlignSelf: 'STRETCH',
      fills: [solid(0.35, 0.38, 0.45)]
    })
    const meta = this.node('FRAME', body.id, {
      name: 'Meta',
      ...autoLayout('HORIZONTAL', 8, 0, { counterAxisAlign: 'CENTER' })
    })
    this.graph.createInstance(avatar.id, meta.id)
    this.text(meta.id, 'Ada Lovelace', 'SF Pro Display', 13, 400)
    const icons = this.node('FRAME', body.id, {
      name: 'Actions',
      ...autoLayout('HORIZONTAL', 12, 0)
    })
    for (let index = 0; index < 3; index++) this.icon(icons.id, 20)
    this.graph.createInstance(button.id, body.id)
    this.components.card = card.id
  }

  header(screenId: string, page: number): void {
    const header = this.node('FRAME', screenId, {
      name: 'Header',
      ...autoLayout('HORIZONTAL', 28, 20, {
        paddingLeft: 48,
        paddingRight: 48,
        counterAxisAlign: 'CENTER',
        layoutAlignSelf: 'STRETCH',
        counterAxisSizing: 'HUG',
        fills: [solid(1, 1, 1, 0.8)],
        effects: [blur('BACKGROUND_BLUR', 24), shadow(1, 0, 0.08)]
      })
    })
    this.icon(header.id, 32, solid(0.27, 0.36, 0.98))
    this.text(header.id, `Northwind ${page + 1}`, 'Circular Std', 20, 700)
    const nav = this.node('FRAME', header.id, {
      name: 'Navigation',
      ...autoLayout('HORIZONTAL', 20, 0, { layoutGrow: 1 })
    })
    for (let index = 0; index < 6; index++) this.graph.createInstance(this.components.nav, nav.id)
    this.graph.createInstance(this.components.button, header.id)
    this.graph.createInstance(this.components.avatar, header.id)
  }

  hero(screenId: string, index: number): void {
    const hero = this.node('FRAME', screenId, {
      name: 'Hero',
      ...autoLayout('HORIZONTAL', 48, 64, {
        layoutAlignSelf: 'STRETCH',
        counterAxisAlign: 'CENTER'
      })
    })
    const copy = this.node('FRAME', hero.id, {
      name: 'Copy',
      ...autoLayout('VERTICAL', 16, 0, { layoutGrow: 1 })
    })
    this.text(copy.id, 'RELEASE NOTES · 2026', 'JetBrains Mono', 13, 400, {
      fills: [solid(0.27, 0.36, 0.98)]
    })
    this.text(copy.id, this.words(6), 'Playfair Display', 56, 700, {
      textAutoResize: 'HEIGHT',
      layoutAlignSelf: 'STRETCH'
    })
    this.text(copy.id, this.words(40), 'Open Sans', 18, 400, {
      textAutoResize: 'HEIGHT',
      layoutAlignSelf: 'STRETCH',
      italic: index % 3 === 0,
      fills: [solid(0.35, 0.38, 0.45)]
    })
    const actions = this.node('FRAME', copy.id, {
      name: 'Actions',
      ...autoLayout('HORIZONTAL', 12, 0)
    })
    this.graph.createInstance(this.components.button, actions.id)
    this.graph.createInstance(this.components.button, actions.id)
    const art = this.node('FRAME', hero.id, {
      name: 'Art',
      width: 560,
      height: 400,
      cornerRadius: 24,
      clipsContent: true,
      fills: this.imageFill(index),
      effects: [shadow(24, 48, 0.18)]
    })
    for (let shape = 0; shape < 40; shape++) {
      const type = this.random.pick(['ELLIPSE', 'STAR', 'POLYGON', 'RECTANGLE'] as const)
      const size = this.random.int(12, 90)
      this.node(type, art.id, {
        name: type.toLowerCase(),
        x: this.random.int(0, 520),
        y: this.random.int(0, 360),
        width: size,
        height: size,
        rotation: this.random.int(0, 90),
        opacity: 0.6 + this.random.next() * 0.4,
        fills: [solid(this.random.next(), this.random.next(), this.random.next(), 0.9)],
        effects: shape % 4 === 0 ? [blur('LAYER_BLUR', this.random.int(4, 16))] : []
      })
    }
  }

  chart(screenId: string): void {
    const section = this.node('FRAME', screenId, {
      name: 'Chart',
      ...autoLayout('VERTICAL', 16, 48, { layoutAlignSelf: 'STRETCH' })
    })
    this.text(section.id, 'Weekly active designers', 'Montserrat', 24, 700)
    const chart = this.node('FRAME', section.id, {
      name: 'Plot',
      width: 1344,
      height: 320,
      layoutAlignSelf: 'STRETCH',
      fills: [solid(0.98, 0.98, 0.99)],
      cornerRadius: 12
    })
    for (let bar = 0; bar < 120; bar++) {
      const height = this.random.int(20, 280)
      this.node('RECTANGLE', chart.id, {
        name: 'Bar',
        x: 24 + bar * 11,
        y: 300 - height,
        width: 8,
        height,
        topLeftRadius: 3,
        topRightRadius: 3,
        independentCorners: true,
        fills: [solid(0.27, 0.36 + (bar % 5) * 0.08, 0.98)]
      })
    }
    for (let line = 0; line < 10; line++) {
      this.node('VECTOR', chart.id, {
        name: 'Grid line',
        x: 0,
        y: 30 * line,
        width: 1344,
        height: 0,
        vectorNetwork: parseSVGPath('M0 0 L1344 0'),
        strokes: [{ ...solid(0.85, 0.87, 0.9), weight: 1, align: 'CENTER' }]
      })
      this.text(chart.id, `${(10 - line) * 100}`, 'Roboto', 11, 400, { x: 4, y: 30 * line + 2 })
    }
    const legend = this.node('FRAME', section.id, {
      name: 'Legend',
      ...autoLayout('HORIZONTAL', 20, 0)
    })
    for (let key = 0; key < 4; key++) {
      const item = this.node('FRAME', legend.id, {
        name: 'Key',
        ...autoLayout('HORIZONTAL', 6, 0, { counterAxisAlign: 'CENTER' })
      })
      this.node('ELLIPSE', item.id, {
        width: 10,
        height: 10,
        fills: [solid(0.27, 0.36 + key * 0.15, 0.98)]
      })
      this.text(item.id, this.words(2), 'Roboto', 12, 400)
    }
  }

  /** A chain of frames and groups twelve deep, ending in a cluster of shapes. */
  nested(screenId: string): void {
    let parent = this.node('FRAME', screenId, {
      name: 'Deep',
      width: 1440,
      height: 240,
      layoutAlignSelf: 'STRETCH',
      fills: [solid(0.95, 0.96, 0.98)],
      clipsContent: true
    })
    for (let depth = 0; depth < 12; depth++) {
      parent = this.node(depth % 3 === 2 ? 'GROUP' : 'FRAME', parent.id, {
        name: `Level ${depth + 1}`,
        x: 8,
        y: 8,
        width: 1400 - depth * 16,
        height: 220 - depth * 8,
        fills: depth % 3 === 2 ? [] : [solid(0.9 - depth * 0.02, 0.92, 0.97, 0.5)],
        clipsContent: depth % 2 === 0
      })
    }
    for (let shape = 0; shape < 20; shape++) {
      this.node(shape % 2 ? 'ELLIPSE' : 'RECTANGLE', parent.id, {
        x: shape * 60,
        y: this.random.int(0, 80),
        width: 40,
        height: 40,
        fills: [solid(this.random.next(), 0.5, 0.8)],
        strokes: [{ ...solid(0.1, 0.1, 0.2), weight: 1, align: 'INSIDE' }]
      })
    }
  }

  cards(screenId: string): void {
    const grid = this.node('FRAME', screenId, {
      name: 'Cards',
      ...autoLayout('VERTICAL', 24, 48, { layoutAlignSelf: 'STRETCH' })
    })
    for (let row = 0; row < 2; row++) {
      const line = this.node('FRAME', grid.id, {
        name: 'Row',
        ...autoLayout('HORIZONTAL', 24, 0)
      })
      for (let column = 0; column < 4; column++)
        this.graph.createInstance(this.components.card, line.id)
    }
  }

  icons(screenId: string): void {
    const grid = this.node('FRAME', screenId, {
      name: 'Icon set',
      ...autoLayout('HORIZONTAL', 24, 48, {
        layoutWrap: 'WRAP',
        primaryAxisSizing: 'FIXED',
        width: 1440,
        layoutAlignSelf: 'STRETCH'
      })
    })
    for (let index = 0; index < 60; index++) this.icon(grid.id, 28)
  }

  table(screenId: string): void {
    const table = this.node('FRAME', screenId, {
      name: 'Table',
      ...autoLayout('VERTICAL', 0, 48, { layoutAlignSelf: 'STRETCH' })
    })
    for (let row = 0; row < 12; row++) {
      const line = this.node('FRAME', table.id, {
        name: 'Row',
        ...autoLayout('HORIZONTAL', 0, 0, {
          layoutAlignSelf: 'STRETCH',
          fills: row % 2 ? [solid(0.97, 0.97, 0.98)] : []
        })
      })
      for (let column = 0; column < 4; column++) {
        const cell = this.node('FRAME', line.id, {
          name: 'Cell',
          ...autoLayout('HORIZONTAL', 0, 12, { layoutGrow: 1 })
        })
        if (row === 0) this.text(cell.id, this.words(2), 'Montserrat', 13, 600)
        else if (column === 3)
          this.text(cell.id, `${this.random.int(10, 9999)}.00`, 'JetBrains Mono', 13)
        else this.text(cell.id, this.words(3), 'Open Sans', 13)
      }
    }
  }

  footer(screenId: string): void {
    const footer = this.node('FRAME', screenId, {
      name: 'Footer',
      ...autoLayout('HORIZONTAL', 64, 48, {
        layoutAlignSelf: 'STRETCH',
        fills: [solid(0.06, 0.07, 0.1)]
      })
    })
    for (let column = 0; column < 4; column++) {
      const links = this.node('FRAME', footer.id, {
        name: 'Column',
        ...autoLayout('VERTICAL', 10, 0)
      })
      this.text(links.id, this.words(1), 'Montserrat', 14, 600, { fills: [solid(1, 1, 1)] })
      for (let link = 0; link < 3; link++)
        this.text(links.id, this.words(2), 'SF Pro Display', 13, 400, {
          fills: [solid(0.7, 0.72, 0.78)]
        })
    }
  }

  screen(pageId: string, page: number, index: number): void {
    const screen = this.node('FRAME', pageId, {
      name: `Screen ${page + 1}.${index + 1}`,
      ...autoLayout('VERTICAL', 0, 0, {
        counterAxisSizing: 'FIXED',
        width: 1440,
        x: (index % 4) * 1640,
        y: Math.floor(index / 4) * 3600,
        clipsContent: true,
        fills: [solid(1, 1, 1)]
      })
    })
    this.header(screen.id, page)
    this.hero(screen.id, page * 31 + index)
    this.chart(screen.id)
    this.nested(screen.id)
    this.cards(screen.id)
    this.icons(screen.id)
    this.table(screen.id)
    this.footer(screen.id)
  }
}

const PAGE_NAMES = ['A: Classic', 'B: Modern', 'C: Dense', 'D: Archive', 'E: Drafts', 'F: Old']

/**
 * Builds the document. Layout is left as the builder sets it: a host that measures text lays it
 * out, as the editor does when it opens the file.
 */
export function buildLargeDocument(options: LargeDocumentOptions = {}): SceneGraph {
  const { pages = 4, screensPerPage = 12, encodeImage, imageCount = 16 } = options
  const builder = new Builder(0x5eed)
  const { graph } = builder
  if (encodeImage) {
    for (let index = 0; index < imageCount; index++) {
      const bytes = encodeImage(index)
      const hash = computeImageHash(bytes)
      graph.images.set(hash, bytes)
      builder.imageHashes.push(hash)
    }
  }
  for (let page = 0; page < pages; page++) {
    const name = PAGE_NAMES[page] ?? `Page ${page + 1}`
    // The graph starts with a page of its own, which becomes the first.
    const first = page === 0 ? graph.getPages()[0] : undefined
    if (first) graph.updateNode(first.id, { name })
    const canvas = first ?? graph.addPage(name)
    if (page === 0) builder.buildComponents(canvas.id)
    for (let index = 0; index < screensPerPage; index++) builder.screen(canvas.id, page, index)
  }
  return graph
}

/** Counts what the document holds, for the benchmark's report. */
export function largeDocumentStats(graph: SceneGraph): LargeDocumentStats {
  const stats: LargeDocumentStats = {
    layers: 0,
    texts: 0,
    instances: 0,
    vectors: 0,
    images: graph.images.size,
    effects: 0,
    maxDepth: 0,
    pages: graph.getPages().length
  }
  const visit = (id: string, depth: number) => {
    for (const node of graph.getChildren(id)) {
      stats.layers++
      if (node.type === 'TEXT') stats.texts++
      if (node.type === 'INSTANCE') stats.instances++
      if (node.type === 'VECTOR') stats.vectors++
      if (node.effects.length > 0) stats.effects++
      stats.maxDepth = Math.max(stats.maxDepth, depth)
      visit(node.id, depth + 1)
    }
  }
  for (const page of graph.getPages()) visit(page.id, 1)
  return stats
}
