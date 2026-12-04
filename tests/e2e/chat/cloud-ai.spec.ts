import { expect, test, type Page } from '@playwright/test'

import { CanvasHelper } from '#tests/helpers/canvas'
import { ChatHarness } from '#tests/helpers/chat/harness'
import {
  CLOUD_AI_MODEL,
  CLOUD_AI_REPLY,
  cloudHomeStorage,
  routeCloudAI
} from '#tests/helpers/cloud/ai'

/** A balance of exactly zero, however the label words it. */
const NO_CREDITS = /^\D*\b0\b\D*$/

test.use({
  storageState: async ({ baseURL }, use) => {
    if (!baseURL) throw new Error('Browser test baseURL is required')
    await use({
      cookies: [],
      origins: [
        {
          origin: new URL(baseURL).origin,
          localStorage: [
            {
              name: 'open-pencil:preferences:v1',
              value: JSON.stringify({ version: 1, onboarding: { aiSetup: 'done' } })
            },
            cloudHomeStorage()
          ]
        }
      ]
    })
  }
})

const closers: (() => Promise<void>)[] = []
test.afterEach(async () => {
  for (const close of closers.splice(0)) await close()
})

/** Sets up a Design model on the signed-in Cloud server, paid for by its workspace. */
async function openCloudChat(
  page: Page,
  baseURL: string | undefined,
  options: Parameters<typeof routeCloudAI>[2]
) {
  const cloud = await routeCloudAI(page, new URL(baseURL ?? '').origin, options)
  closers.push(cloud.close)
  const chat = new ChatHarness(page)
  await chat.open()
  await new CanvasHelper(page).waitForInit()
  await chat.chatTab.click()
  // Forevector: signed in to a server whose plan includes AI, the chat starts on its default
  // model, paid for by that workspace, with nothing to set up.
  await expect(chat.profileTrigger).toContainText(CLOUD_AI_MODEL)
  await chat.input.waitFor()
  return {
    chat,
    cloud,
    credits: chat.panel.getByTestId('chat-cloud-credits'),
    /**
     * The credits left once a reply has used some context: the chat's context meter then holds
     * them in its popover, which this opens.
     */
    spent: async () => {
      await chat.panel.getByTestId('chat-context-meter').click()
      return page.getByTestId('chat-context-popover').getByTestId('chat-cloud-credits')
    },
    toast: page.locator('[data-slot="toast"]')
  }
}

test('a Cloud model answers through the AI service and its credits go down', async ({
  page,
  baseURL
}) => {
  const { chat, cloud, credits, spent } = await openCloudChat(page, baseURL, { allowance: 1000 })
  await expect(credits).toContainText('1,000')

  await chat.submit('Say hello')

  await expect(chat.assistantMessage()).toContainText(CLOUD_AI_REPLY)
  await expect(await spent()).toContainText('700')
  expect(cloud.unexpected).toEqual([])
})

test('a self-hosted allowance that runs out offers nothing to buy', async ({ page, baseURL }) => {
  const { chat, spent, toast } = await openCloudChat(page, baseURL, { allowance: 300 })
  await chat.submit('Say hello')
  await expect(chat.assistantMessage()).toContainText(CLOUD_AI_REPLY)
  const credits = await spent()
  await expect(credits).toHaveText(NO_CREDITS)
  await expect(credits).not.toHaveRole('button')
  await page.keyboard.press('Escape')

  await chat.submit('Say hello again')

  await expect(toast).toBeVisible()
  await expect(toast.getByRole('button', { name: 'Manage plan' })).toHaveCount(0)
})

test('a Cloud that bills offers its plan once the credits run out', async ({ page, baseURL }) => {
  const { chat, spent, toast } = await openCloudChat(page, baseURL, {
    allowance: 300,
    billingURL: 'https://billing.example.com/portal'
  })
  await chat.submit('Say hello')
  await expect(chat.assistantMessage()).toContainText(CLOUD_AI_REPLY)
  const credits = await spent()
  await expect(credits).toHaveText(NO_CREDITS)
  await expect(credits).toHaveRole('button')
  await page.keyboard.press('Escape')

  await chat.submit('Say hello again')

  await expect(toast.getByRole('button', { name: 'Manage plan' })).toBeVisible()
})
