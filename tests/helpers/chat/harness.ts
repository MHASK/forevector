import type { Page } from '@playwright/test'

export class ChatHarness {
  constructor(readonly page: Page) {}

  /**
   * The editor's chat, in the left pane. Forevector: Home's agent pane, kept alive behind the
   * editor, holds a chat panel of its own, so the chat is read inside the editor's left pane.
   */
  get panel() {
    return this.page.getByTestId('layers-panel').getByTestId('chat-panel')
  }

  get input() {
    return this.panel.getByRole('textbox', { name: 'Describe a change' })
  }

  /** Forevector: the chat is the nav rail's Agents view, not a right-panel tab. */
  get chatTab() {
    return this.page.getByTestId('fv-rail-agents')
  }

  /** The chat's "More options in Settings" link while no AI is set up. */
  get openSettingsLink() {
    return this.panel.getByTestId('provider-setup-open-settings')
  }

  get designTab() {
    return this.page.getByRole('tab', { name: 'Design' })
  }

  get apiKeyInput() {
    return this.page.getByTestId('provider-settings-api-key')
  }

  get sendButton() {
    return this.panel.getByTestId('chat-send-button')
  }

  /** The composer's model picker (Aura's): its button names the model in use. */
  get profileTrigger() {
    return this.panel.getByTestId('composer-model-trigger')
  }

  get modelMenu() {
    return this.page.getByTestId('composer-model-menu')
  }

  /**
   * Settings > AI. The picker's "Add models" only picks which models its menu lists, so the
   * models themselves are reached through Settings (⌘,).
   */
  async openModelSettings(): Promise<void> {
    await this.page.keyboard.press(process.platform === 'darwin' ? 'Meta+,' : 'Control+,')
    await this.page.getByTestId('settings-section-ai').click()
  }

  /** Settings > AI's models by hand, kept in its Advanced; Settings must be open on AI. */
  async showModelList(): Promise<void> {
    await this.page.getByTestId('settings-ai-panel').getByTestId('settings-advanced').click()
  }

  userMessage() {
    return this.panel.getByTestId('chat-message-user').last()
  }

  assistantMessage() {
    return this.panel.getByTestId('chat-message-assistant').last()
  }

  async open(): Promise<void> {
    await this.page.goto('/?test')
    await this.page.evaluate(async () => {
      const themeModulePath = '/src/app/shell/theme.ts'
      const themeModule = await import(themeModulePath)
      themeModule.useAppTheme().setTheme('dark')
    })
    await this.page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  }

  async configureOpenRouter(apiKey: string): Promise<void> {
    await this.chatTab.click()
    await this.openSettingsLink.click()
    await this.showModelList()
    await this.page.locator('[data-model-id]').first().click()
    await this.page.getByTestId('settings-model-provider').click()
    await this.page.getByRole('option', { name: 'OpenRouter' }).click()
    await this.page.getByLabel('Name').fill('Claude Sonnet')
    await this.apiKeyInput.fill(apiKey)
    await this.page.getByRole('button', { name: 'Save model' }).click()
    await this.page.getByTestId('app-settings-done').click()
    await this.input.waitFor()
  }

  /** The composer's ＋ menu ("Add context"), then one of its rows. */
  async addContext(row: 'Mention the selected layers' | 'Add images'): Promise<void> {
    await this.panel.getByRole('button', { name: 'Add context' }).click()
    await this.page.getByRole('menuitem', { name: new RegExp(`^${row}`) }).click()
  }

  async submit(text: string): Promise<void> {
    await this.input.fill(text)
    await this.input.press('Enter')
  }
}
