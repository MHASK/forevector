/**
 * The extension's background: its keyboard commands, each run in the tab it was pressed in. The
 * toolbar button opens the popup instead (`popup.ts`). Nothing here reaches the network.
 */
import { copyPageIn, pickIn } from './tab'

chrome.commands.onCommand.addListener((command, tab) => {
  const tabId = tab?.id
  if (tabId === undefined) return
  // A page the extension may not reach just stays as it is; there is nowhere to say so.
  if (command === 'capture-page') void copyPageIn(tabId, true).catch(() => undefined)
  if (command === 'pick-element') void pickIn(tabId).catch(() => undefined)
})
