import { messageStores, type MessagesOf } from '@open-pencil/vue/i18n'

import { fvMessages } from '@/app/forevector/messages'
import { FOREVECTOR_PRODUCT_NAME } from '@/constants'

/**
 * Forevector: the welcome file's words in the current locale, with the names it points at taken
 * from the screens that show them, so a step names a tab or a menu exactly as the app does.
 */
export interface WelcomeCopy {
  t: MessagesOf<'welcome'>
  product: string
  claude: string
  codex: string
  /** Where a terminal agent is connected, as a path through Settings. */
  connectPath: string
  /** Where tasks live, as a path from Home. */
  boardPath: string
  brand: string
  share: string
  readyForDev: string
  copyAsPNG: string
  copyAsSVG: string
  copyAsCode: string
}

/** Names that read the same in every language, as the app writes them. */
export const AGENT_NAMES = { claude: 'Claude Code', codex: 'Codex' } as const
/** Teammates in the examples. */
export const TEAMMATES = ['Maya', 'Leo', 'Sam'] as const

export function welcomeCopy(): WelcomeCopy {
  const settings = messageStores.settings.get()
  const connect = messageStores['ai/connect'].get()
  const menu = messageStores.menu.get()
  const home = messageStores['work/home'].get()
  return {
    t: messageStores.welcome.get(),
    product: FOREVECTOR_PRODUCT_NAME,
    ...AGENT_NAMES,
    connectPath: [settings.title, settings.groupAI, connect.terminalTitle].join(' → '),
    boardPath: [home.home, home.board].join(' → '),
    brand: fvMessages.brand.title,
    share: messageStores.collaboration.get().share,
    readyForDev: messageStores.statuses.get().readyForDev,
    copyAsPNG: menu.copyAsPNG,
    copyAsSVG: menu.copyAsSVG,
    copyAsCode: menu.copyAsReact
  }
}
