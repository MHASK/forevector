import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { FIXTURES } from '@open-pencil/test-support/paths'

import { CanvasHelper } from '#tests/helpers/canvas'

// Forevector: nothing the person did not ask for opens over a file. A fresh profile, loaded as a
// person would load the app (without `?test` and with none of the stored preferences the other
// browser tests start from), sees the first-run screens only on Home, and no AI setup dialog,
// usage-stats card, campaign, or toast at all.
test.use({ storageState: { cookies: [], origins: [] } })

const FILE_URL = 'https://files.example.test/simple.pen'

/** Serves a small design file where a web link points, as a site that allows other sites does. */
async function serveFile(page: Page) {
  const body = await readFile(join(FIXTURES, 'pencil_simple.pen'))
  await page.route(FILE_URL, (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body
    })
  )
}

/** What would cover the window: a dialog, an alert, a toast, or the first-run screens. */
async function expectNothingOver(page: Page) {
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
  await expect(page.getByTestId('onboarding')).toHaveCount(0)
}

test('a fresh profile opening a file sees nothing over it, and the first run waits for Home', async ({
  page
}) => {
  await serveFile(page)
  await page.goto(`/?file=${encodeURIComponent(FILE_URL)}`)
  await new CanvasHelper(page).waitForInit()
  await expect(page.getByTestId('canvas-element')).toBeVisible()
  // Whatever the launch would offer, it offers once the window settles.
  await page.waitForLoadState('networkidle')
  await expectNothingOver(page)

  // The next launch that lands on Home shows the first run, which the file only put off.
  await page.goto('/')
  await expect(page.getByTestId('onboarding')).toBeVisible()
  await expect(page.getByTestId('ai-setup-dialog')).toHaveCount(0)
})

test('a fresh profile on Home sees the first run and no AI setup dialog', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('onboarding')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page.getByTestId('ai-setup-dialog')).toHaveCount(0)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
})
