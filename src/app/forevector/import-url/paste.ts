/**
 * Forevector: a web address pasted on the canvas. It pastes as text, as any text does, and a
 * notice offers to import the page it names in its place: on the desktop as the page's scripts
 * built it (`render.ts`), in the browser as the HTML its site sends, which says so. The page lands
 * as one frame the size of the window it was laid out in, where the text was, as one paste.
 * Only an address the person may import from (`address.ts`): a pasted address counts as given by
 * the person, so this computer's own pages are offered and its network's never.
 */
import type { Editor } from '@open-pencil/core'
import { remoteFileTitle } from '@open-pencil/core/io/remote'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import { loadHTMLImporter } from '@/app/document/io/importer'
import { pageFetch } from '@/app/document/io/url/fetch'
import { importIconMatcher } from '@/app/editor/icons/provider'
import { toast } from '@/app/shell/ui'

import { webAddressProblem } from './address'
import { fetchPublicPage } from './page'
import { renderPublicPage, RENDERS_PAGE_SCRIPTS } from './render'

/** The longest address offered, as an agent's `import_html` takes. */
const ADDRESS_MAX = 2048

/**
 * The web address pasted text is, alone, as copied from a browser's address bar: a whole `http:`
 * or `https:` address with nothing else around it. Null for any other text.
 */
export function pastedWebAddress(text: string): URL | null {
  const trimmed = text.trim()
  if (trimmed.length === 0 || trimmed.length > ADDRESS_MAX || /\s/.test(trimmed)) return null
  if (!/^https?:\/\//i.test(trimmed) || !URL.canParse(trimmed)) return null
  const url = new URL(trimmed)
  return url.hostname ? url : null
}

/** Whether a pasted address is one whose page may be imported. */
export function importableAddress(url: URL): boolean {
  return webAddressProblem(url, { typed: true }) === null
}

/** The frame's name: the page's title, or the address's own name. */
function pageTitle(html: string, url: string): string {
  const title = new DOMParser().parseFromString(html, 'text/html').title.trim()
  return title || remoteFileTitle(new URL(url))
}

/**
 * Imports the page at `url` as layers at `point`, as one paste. `beforePaste` runs once there is
 * something to paste, as Paste as layers takes its text back. Says why when nothing is pasted,
 * and in the browser, where the page's scripts never run, says so once the page is in.
 * `renderer` renders the page in place of the desktop app's, for checks outside it.
 */
export async function importPageAt(
  editor: Editor,
  url: URL,
  point: Vector,
  beforePaste?: () => void,
  { renderer = renderPublicPage }: { renderer?: typeof renderPublicPage } = {}
): Promise<boolean> {
  const files = messageStores.files.get()
  const progress = toast.startProgress(files.importingWebPage({ name: url.host }))
  try {
    const { HTML_IMPORT_VIEWPORT, browserHTMLToDesignDocument, loadPageFontFaces } =
      await loadHTMLImporter()
    const viewport = HTML_IMPORT_VIEWPORT
    const page = await fetchPublicPage(url.href, { typed: true, render: viewport, renderer })
    const fetch = pageFetch(page.url)
    const styled = await browserHTMLToDesignDocument(page.html, {
      compute: { layout: true, viewport },
      baseURL: page.url,
      importLinkedStylesheets: true,
      fetch
    })
    const snapshot = await editor.prepareStyledHTML(styled, {
      matchIcon: importIconMatcher(editor),
      pageFamilies: await loadPageFontFaces(styled, fetch),
      pageName: pageTitle(page.html, page.url),
      pageWindow: viewport
    })
    if (!snapshot) {
      toast.info(files.importWebPageEmpty)
      return false
    }
    beforePaste?.()
    await editor.pasteSnapshot(snapshot, point)
    if (!page.rendered) {
      toast.info(
        RENDERS_PAGE_SCRIPTS ? files.importedWebPageUnrendered : files.importedWebPageWithoutScripts
      )
    }
    return true
  } catch (error) {
    toast.error(files.importWebPageFailed({ error: errorMessage(error) }))
    return false
  } finally {
    progress.dismiss()
  }
}

/**
 * Offers to import the page a pasted address names, in place of the text just pasted, while
 * `takeBackText` can still take that paste back. No offer for an address that may not be imported.
 */
export function offerPageImport(
  editor: Editor,
  url: URL,
  point: Vector,
  takeBackText: () => void
): void {
  if (!importableAddress(url)) return
  const files = messageStores.files.get()
  toast.info(files.pastedWebAddress, {
    label: files.importWebPage,
    run: (toastId) => {
      toast.remove(toastId)
      void importPageAt(editor, url, point, takeBackText)
    }
  })
}
