import { createDocumentGraph } from '@open-pencil/core'
import { renderRoots } from '@open-pencil/core/design-jsx'
import { setPageBackgrounds } from '@open-pencil/core/figma-api'
import type { TreeNode } from '@open-pencil/design-jsx'
import { Fragment } from '@open-pencil/design-jsx/jsx-runtime'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'

import {
  changeAnimation,
  newReaction,
  newTrigger,
  nextFlowPosition,
  nodeAction
} from '@/app/forevector/prototype/model'

import { agentColumn } from './columns/agent'
import { branchColumn } from './columns/branch'
import { colorColumn } from './columns/color'
import { componentsColumn } from './columns/components'
import { prototypeColumn, prototypeParts, type PrototypeParts } from './columns/prototype'
import { teamColumn } from './columns/team'
import type { WelcomeCopy } from './copy'
import { column, COLUMN, FONT, LOOK, words } from './kit'

/**
 * Forevector: the welcome file, built as a document graph from design JSX: a title, then six
 * columns side by side, each a numbered tour of one part of the app with examples to select, and
 * beside the last a section with the two screens column D wires into a prototype. Text is
 * measured by whichever editor canvas is open, so build it while one is (`file.ts`).
 */

/** Where the columns start, under the title. */
const COLUMNS_TOP = 184

function titles({ t, product }: WelcomeCopy): TreeNode[] {
  return [
    words(t.title({ product }), {
      x: 0,
      y: 0,
      font: FONT,
      size: 56,
      lineHeight: 64,
      weight: 600,
      letterSpacing: -1.4
    }),
    words(t.subtitle, { x: 0, y: 80, size: 24, lineHeight: 32, color: LOOK.muted })
  ]
}

export interface WelcomeGraph {
  graph: SceneGraph
  pageId: string
  /** The first screen of the sign in flow, where the prototype starts. */
  flowStartId: string
}

export async function buildWelcomeGraph(copy: WelcomeCopy): Promise<WelcomeGraph> {
  const graph = createDocumentGraph('design', 'light')
  const [page] = graph.getPages()
  graph.updateNode(page.id, { name: copy.t.title({ product: copy.product }) })
  setPageBackgrounds(graph, page, [colorToFill(LOOK.page)])

  const specs = [
    agentColumn(copy),
    branchColumn(copy),
    componentsColumn(copy),
    prototypeColumn(copy),
    colorColumn(copy),
    teamColumn(copy)
  ]
  const step = COLUMN.width + COLUMN.gap
  const columns = specs.map((spec, index) => column(spec, index * step, COLUMNS_TOP))
  // The screens get a section of their own after the last column, as far from it as columns are.
  const parts = prototypeParts(copy, specs.length * step, COLUMNS_TOP)
  const roots = [...titles(copy), ...columns, parts.screens]

  const wanted = new Set<TreeNode>([parts.signIn, parts.signedIn, parts.signInButton, parts.back])
  const ids = new Map<TreeNode, string>()
  await renderRoots(graph, Fragment({ children: roots }), {
    parentId: page.id,
    onNode: (tree, node) => {
      if (wanted.has(tree)) ids.set(tree, node.id)
    }
  })
  const id = (tree: TreeNode): string => {
    const found = ids.get(tree)
    if (!found) throw new Error('The welcome file lost a layer while it was built')
    return found
  }
  wirePrototype(graph, copy, parts, id)
  return { graph, pageId: page.id, flowStartId: id(parts.signIn) }
}

/** Joins the screens: the first starts the flow, Sign in goes on, Back comes back. */
function wirePrototype(
  graph: SceneGraph,
  { t }: WelcomeCopy,
  parts: PrototypeParts,
  id: (tree: TreeNode) => string
): void {
  const signInId = id(parts.signIn)
  const signedInId = id(parts.signedIn)
  graph.updateNode(signInId, {
    flowStartingPoint: {
      name: t.prototypeFlowName,
      description: '',
      position: nextFlowPosition([])
    }
  })
  graph.updateNode(id(parts.signInButton), {
    reactions: [
      {
        ...newReaction(signedInId),
        actions: [
          {
            ...nodeAction('NAVIGATE', signedInId),
            transition: changeAnimation(null, 'DISSOLVE')
          }
        ]
      }
    ]
  })
  graph.updateNode(id(parts.back), {
    reactions: [{ ...newReaction(), trigger: newTrigger(), actions: [{ type: 'BACK' }] }]
  })
}
