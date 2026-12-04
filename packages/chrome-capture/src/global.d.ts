/**
 * The part of the extension API this extension uses, declared here since no typings for it are
 * installed: running a script in the tab it was given (`activeTab` + `scripting`), its keyboard
 * commands, finding the tab its popup belongs to, and its messages in the browser's language.
 */

declare namespace chrome {
  namespace i18n {
    function getMessage(name: string, substitutions?: string | string[]): string
  }

  namespace tabs {
    interface Tab {
      id?: number
      url?: string
    }
    function query(query: { active: boolean; currentWindow: boolean }): Promise<Tab[]>
  }

  namespace scripting {
    interface InjectionResult<T> {
      result?: T
      frameId: number
    }
    function executeScript(injection: {
      target: { tabId: number }
      files: string[]
    }): Promise<InjectionResult<unknown>[]>
    function executeScript<Args extends unknown[], T>(injection: {
      target: { tabId: number }
      func: (...args: Args) => T
      args?: Args
    }): Promise<InjectionResult<Awaited<T>>[]>
  }

  namespace commands {
    const onCommand: {
      addListener(listener: (command: string, tab?: tabs.Tab) => void): void
    }
  }
}
