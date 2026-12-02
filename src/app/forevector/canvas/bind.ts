/**
 * Variables on the canvas, applied the way Figma applies them: a field takes a variable of its
 * own kind (a color for a fill, a number for a gap or a radius). It is written into the element's
 * inline style as `var(--name)`, so the artboard's file says it plainly, and the artboard links
 * tokens/build/tokens.css so a browser resolves it. Detaching writes the value it shows back.
 *
 * In the editor the frames also get the project's current variables as a style of their own
 * (dropped on save), so an artboard shows a variable's new value at once, and frames without a
 * base URL (a folder opened from disk) resolve them at all.
 */
import { computed } from 'vue'

import { cssDeclarations } from './brand/token/css'
import { BUILD_CSS, builtCSS, tokens } from './brand/token/store'
import { groupOf, resolveChoice } from './brand/variables'
import { cssColorToHex } from './inspect'
import { commit, project, selectedBoard, selectedElement } from './state'

export type VariableKind = 'color' | 'number'

export interface VariableOption {
  /** As the variable is named: `color.blue.500`. */
  name: string
  /** Its CSS custom property: `--color-blue-500`. */
  css: string
  kind: VariableKind
  /** A unitless number, which a length takes in px. */
  unitless: boolean
  /** Its value in the first mode, as CSS. */
  value: string
  collection: string
  group: string
  leaf: string
}

/** The kind of field each type of variable fills. */
const KINDS: Partial<Record<string, VariableKind>> = {
  color: 'color',
  dimension: 'number',
  number: 'number'
}

export const variableOptions = computed<VariableOption[]>(() => {
  const store = tokens.value
  if (!store) return []
  return resolveChoice(store).flatMap((token) => {
    if (token.error) return []
    const kind = KINDS[token.type]
    const declaration = kind ? cssDeclarations(token)[0] : undefined
    if (!kind || !declaration) return []
    const { group, leaf } = groupOf(token.name)
    return [
      {
        name: token.name,
        css: declaration[0],
        kind,
        unitless: token.type === 'number',
        value: declaration[1],
        collection: token.set.split('/')[0] ?? token.set,
        group,
        leaf
      }
    ]
  })
})

export function variablesOf(kind: VariableKind): VariableOption[] {
  return variableOptions.value.filter((option) => option.kind === kind)
}

const BOUND = /^(?:calc\(\s*)?var\(\s*(--[\w-]+)\s*\)(?:\s*\*\s*1px\s*\))?$/

/** The variable a property of the element is bound to, from its inline style. */
export function boundVariable(
  element: HTMLElement | null,
  property: string
): VariableOption | null {
  const written = element?.style.getPropertyValue(property).trim() ?? ''
  const css = BOUND.exec(written)?.[1]
  if (!css) return null
  return (
    variableOptions.value.find((option) => option.css === css) ?? {
      name: css.slice(2),
      css,
      kind: 'number',
      unitless: false,
      value: '',
      collection: '',
      group: '',
      leaf: css.slice(2)
    }
  )
}

/** The value a property takes for a variable: a unitless number becomes a length in px. */
function reference(option: VariableOption, length: boolean): string {
  return option.unitless && length ? `calc(var(${option.css}) * 1px)` : `var(${option.css})`
}

const LINK = `<link rel="stylesheet" href="${BUILD_CSS}">`

/** The artboard's file with the variables' stylesheet linked in its head, once. */
export function withTokensLink(source: string): string {
  if (source.includes(BUILD_CSS)) return source
  const doc = new DOMParser().parseFromString(source, 'text/html')
  const root = doc.querySelector('x-dc')
  if (root) {
    let helmet = root.querySelector(':scope > helmet')
    if (!helmet) {
      helmet = doc.createElement('helmet')
      root.prepend(helmet)
    }
    helmet.insertAdjacentHTML('beforeend', LINK)
  } else {
    doc.head.insertAdjacentHTML('beforeend', LINK)
  }
  return `<!doctype html>\n${doc.documentElement.outerHTML}\n`
}

function linkTokens(board: string, doc: Document) {
  const file = project.value?.files.get(board)
  if (file) file.source = withTokensLink(file.source)
  if (!doc.head.querySelector(`link[href$="${BUILD_CSS}"]`)) {
    doc.head.insertAdjacentHTML('beforeend', LINK)
  }
  syncTokens(doc)
}

/**
 * Binds properties of the selected element to a variable, as one step, or with `null` detaches
 * them, keeping the values they show. `length` says they are lengths, which a unitless number
 * fills in px.
 */
export function bindVariables(
  properties: string[],
  option: VariableOption | null,
  length = true
): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board) return
  if (option) linkTokens(board, element.ownerDocument)
  for (const property of properties) {
    if (option) {
      element.style.setProperty(property, reference(option, length))
    } else {
      const used = getComputedStyle(element).getPropertyValue(property).trim()
      element.style.setProperty(property, cssColorToHex(used) ?? used)
    }
  }
  commit(board)
}

export function bindVariable(property: string, option: VariableOption | null, length = true): void {
  bindVariables([property], option, length)
}

const TOKENS_STYLE = 'data-fv-tokens'

/** The project's variables as CSS, as tokens/build/tokens.css has them once saved. */
export const tokensCSS = computed(() => {
  const store = tokens.value
  if (!store) return ''
  return builtCSS(store)
})

/** Gives a frame that links the variables' stylesheet their current values, or takes them away. */
export function syncTokens(doc: Document | null | undefined): void {
  const head = doc?.head
  if (!head) return
  let style = head.querySelector(`style[${TOKENS_STYLE}]`)
  if (!head.querySelector(`link[href$="${BUILD_CSS}"]`) || !tokensCSS.value) {
    style?.remove()
    return
  }
  if (!style) {
    style = head.ownerDocument.createElement('style')
    style.setAttribute(TOKENS_STYLE, '')
    style.setAttribute('data-fv-editor', '')
    head.append(style)
  }
  if (style.textContent !== tokensCSS.value) style.textContent = tokensCSS.value
}
