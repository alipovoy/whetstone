import { expect, test } from '@playwright/test'
import { algorithms, stored } from './content.ts'

const title = algorithms.problems[0].wordings[0].title

test('export, import into a fresh browser, see the same work', async ({ page, browser }) => {
  await page.goto('./#/settings/topics')
  await page.getByRole('textbox', { name: 'New topic name' }).fill('Kept')
  await page.getByRole('button', { name: 'Create topic' }).click()
  await page.goto('./#/coding')
  await page.getByRole('button', { name: `Start ${title}` }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(title)

  await page.goto('./#/settings/data')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export to a file' }).click()
  const file = await (await downloading).path()

  // A new context has no site data, as after clearing it.
  const fresh = await (await browser.newContext()).newPage()
  await fresh.goto('./#/settings/data')
  await fresh.getByLabel('Exported file').setInputFiles(file)
  await expect(fresh.getByRole('row', { name: /^Topics/ })).toContainText('1')
  await fresh.getByRole('button', { name: 'Import' }).click()
  await expect(fresh.getByRole('alert')).toContainText('Imported 1 topic, 1 attempt, 0 quizzes.')

  // Saved, so it is there after a reload.
  await expect
    .poll(async () => (await stored<{ name: string }[]>(fresh, 'topics')).map((t) => t.name))
    .toContain('Kept')
  await fresh.reload()
  await fresh.getByRole('link', { name: 'Topics' }).click()
  await expect(fresh.getByRole('listitem', { name: 'Kept' })).toBeVisible()
  await fresh.getByRole('link', { name: 'Whetstone' }).click()
  await expect(fresh.getByRole('heading', { name: `Continue: ${title}` })).toBeVisible()
  await fresh.context().close()
})
