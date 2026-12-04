import { test, expect } from '#tests/helpers/chat/fixture'

test('recovering an unsaved document restores its selected conversation automatically', async ({
  configuredChat: chat,
  page
}) => {
  await page.evaluate(async () => {
    const editor = window.openPencil?.getStore?.()
    if (!editor) throw new Error('Missing editor')
    editor.createShape('RECTANGLE', 100, 100, 200, 100)
    await editor.persistRecoveryNow()
  })
  await chat.submit('Conversation belonging to recovered document')
  await expect(chat.assistantMessage()).toBeVisible()
  // Switching conversations forces a durable flush; choose the original before reload.
  await page.getByRole('button', { name: 'New chat', exact: true }).click()
  await page.getByRole('button', { name: 'Conversation history', exact: true }).click()
  await page
    .getByRole('button', { name: 'Conversation belonging to recovered document', exact: true })
    .click()
  await page.reload()
  // Forevector: unsaved work waits in Home's file list, where a click opens it, not in a dialog.
  await page.getByTestId('fv-rail-home').click()
  await page
    .getByTestId(/^home-list-row-unsaved:/)
    .first()
    .click()
  await chat.chatTab.click()
  await expect(chat.userMessage()).toContainText('Conversation belonging to recovered document')
  await expect(chat.assistantMessage()).toBeVisible()
  await expect(chat.panel.getByTestId('chat-title')).toHaveText(
    'Conversation belonging to recovered document'
  )
})
