/**
 * Forevector: what Copy link's links open to. A layer is selected and zoomed to on its own page;
 * a page, linked from the Pages list's Copy link, is opened. A desktop link names its target, a
 * layer first, then a page of that name.
 */
import {
  focusNodesByName,
  focusNodesOnTheirPage,
  type FocusByNameResult,
  type FocusStore
} from '@/app/editor/selection/focus'

/** Opens the page `id` names, or selects the layer and zooms to it on its page. */
export async function focusLinkedNode(store: FocusStore, id: string): Promise<boolean> {
  if (store.graph.getNode(id)?.type === 'CANVAS') {
    await store.switchPage(id)
    return store.state.currentPageId === id
  }
  return focusNodesOnTheirPage(store, [id])
}

/** The layers named `name`, as `focusNodesByName` finds them; else the page of that name. */
export async function focusLinkedName(store: FocusStore, name: string): Promise<FocusByNameResult> {
  const layers = await focusNodesByName(store, name)
  if (layers !== 'missing') return layers
  const page = store.graph.getPages().find((entry) => entry.name === name)
  if (!page) return 'missing'
  await store.switchPage(page.id)
  return 'found'
}
