import { expect, test } from '#tests/helpers/chat/fixture'

// Forevector: the chat opens in the rail's Agents view; the right panel keeps its Design tab.
test('⌘J opens the chat in the Agents view', async ({ chat }) => {
  await chat.designTab.waitFor()
  await chat.page.getByTestId('fv-rail-file').click()
  await expect(chat.chatTab).toHaveAttribute('aria-pressed', 'false')
  await chat.page.keyboard.press('Meta+j')
  await expect(chat.chatTab).toHaveAttribute('aria-pressed', 'true')
  await expect(chat.input).toBeVisible()
  await expect(chat.designTab).toHaveAttribute('data-state', 'active')
})

test('the Agents view directs provider setup to unified settings', async ({ chat }) => {
  await chat.chatTab.click()
  await expect(chat.panel.getByText('Connect AI to start')).toBeVisible()
  await expect(chat.openSettingsLink).toBeVisible()
  await expect(chat.apiKeyInput).toBeHidden()
})

test('saving an API key in Settings opens the chat interface', async ({ chat }) => {
  await chat.chatTab.click()
  await chat.openSettingsLink.click()
  await expect(chat.page.getByTestId('app-settings-dialog')).toBeVisible()
  await chat.showModelList()
  await chat.page.locator('[data-model-id]').first().click()
  await chat.page.getByTestId('settings-model-provider').click()
  await chat.page.getByRole('option', { name: 'OpenRouter' }).click()
  await chat.page.getByLabel('Name').fill('Claude Sonnet')
  await chat.apiKeyInput.fill('sk-or-test-key-12345')
  await chat.page.getByRole('button', { name: 'Save model' }).click()
  await chat.page.getByTestId('app-settings-done').click()

  await expect(chat.input).toBeVisible()
  await expect(chat.panel.getByText('Describe what you want to create or change.')).toBeVisible()
})
