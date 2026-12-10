import { expect, test } from '@playwright/test'
import { algorithms } from './content.ts'

const problem = algorithms.problems[0]
const title = problem.wordings[0].title

test.use({ serviceWorkers: 'allow' })

test('installable; offline after one visit, a problem still runs', async ({ page, context }) => {
  await page.goto('./')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = await page.request.get(href!)
  expect(await manifest.json()).toMatchObject({ name: 'Whetstone', display: 'standalone' })
  // Installed once the worker has kept the build and Python, and controls the page.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 90_000,
  })
  const kept = await page.evaluate(async () => {
    const names = await caches.keys()
    const python = names.find((n) => n.includes(' python '))
    return python ? (await (await caches.open(python)).keys()).length : 0
  })
  expect(kept).toBe(4)

  await context.setOffline(true)
  // The worker's own requests are cut off too: what it has not kept fails.
  expect(
    await page.evaluate(() =>
      fetch(`./nowhere-${Date.now()}`).then(
        (r) => r.status,
        () => 'failed',
      ),
    ),
  ).toBe('failed')
  await page.reload()
  await page.getByRole('link', { name: 'Coding problems' }).click()
  await page.getByRole('button', { name: `Start ${title}` }).click()
  await expect(page.getByText('Python is ready')).toBeVisible({ timeout: 90_000 })
  const editor = page.getByRole('textbox', { name: 'Solution code' })
  await editor.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(problem.reference_solution)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+Enter')
  const visible = problem.visible_tests.length
  await expect(page.getByRole('region', { name: 'Test results' })).toContainText(
    `${visible} of ${visible} tests passed`,
  )
})
