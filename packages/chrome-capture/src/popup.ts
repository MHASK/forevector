/**
 * The toolbar popup: copy the whole page, or pick one element of it, then paste into a Tomadora
 * file. A page whose clipboard could not be written from inside it is copied from here, as the
 * popup has the click.
 */
import type { CopyOutcome } from './capture/api'
import { RestrictedPageError, copyPageIn, pickIn } from './tab'

function message(name: string): string {
  return chrome.i18n.getMessage(name) || name
}

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id)
  if (!(found instanceof type)) throw new Error(`The popup has no #${id}`)
  return found
}

const pageButton = element('copy-page', HTMLButtonElement)
const pickButton = element('pick-element', HTMLButtonElement)
const status = element('status', HTMLParagraphElement)

for (const node of Array.from(document.querySelectorAll<HTMLElement>('[data-message]'))) {
  node.textContent = message(node.dataset.message ?? '')
}

function say(name: string): void {
  status.textContent = message(name)
}

async function activeTab(): Promise<number | undefined> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true })
  return tabs.at(0)?.id
}

async function written(outcome: CopyOutcome): Promise<string> {
  if (!outcome.ok) return outcome.reason === 'too-large' ? 'statusTooLarge' : 'statusFailed'
  if (outcome.copied) return 'statusCopied'
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([outcome.markup], { type: 'text/html' }),
        'text/plain': new Blob([outcome.markup], { type: 'text/plain' })
      })
    ])
    return 'statusCopied'
  } catch {
    return 'statusFailed'
  }
}

function failure(error: unknown): string {
  return error instanceof RestrictedPageError ? 'statusRestricted' : 'statusFailed'
}

async function copyPage(): Promise<void> {
  const tabId = await activeTab()
  if (tabId === undefined) return say('statusRestricted')
  pageButton.disabled = true
  say('statusCopying')
  try {
    say(await written(await copyPageIn(tabId)))
  } catch (error) {
    say(failure(error))
  } finally {
    pageButton.disabled = false
  }
}

async function pickElement(): Promise<void> {
  const tabId = await activeTab()
  if (tabId === undefined) return say('statusRestricted')
  try {
    await pickIn(tabId)
    // The page takes the next click; the popup would take it otherwise.
    window.close()
  } catch (error) {
    say(failure(error))
  }
}

pageButton.addEventListener('click', () => void copyPage())
pickButton.addEventListener('click', () => void pickElement())
