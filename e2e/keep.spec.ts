import { expect, test, type Page } from '@playwright/test'
import { algorithms, stored } from './content.ts'

const problem = algorithms.problems[1]
const title = problem.wordings[0].title

const savedCode = async (page: Page) =>
  (await stored<{ code: string }[]>(page, 'attempts')).map((a) => a.code)

test('start a problem, reload, continue, grade, find it in the list', async ({ page }) => {
  await page.goto('./#/coding')
  const row = page.getByRole('listitem', { name: title })
  await page.getByRole('button', { name: `Start ${title}` }).click()
  await page.getByRole('button', { name: 'Show hint 1 (max score 90)' }).click()

  const editor = page.getByRole('textbox', { name: 'Solution code' })
  await editor.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(problem.reference_solution)
  await expect.poll(() => savedCode(page)).toContain(problem.reference_solution)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(title)
  await page.getByRole('link', { name: 'Coding problems' }).click()
  await expect(row).toContainText('In progress')
  await page.getByRole('button', { name: `Resume ${title}` }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(title)
  await expect(page.getByRole('region', { name: 'Hints' })).toContainText(problem.hints[0])
  await expect.poll(() => editor.innerText()).toBe(problem.reference_solution)

  await expect(page.getByText('Python is ready')).toBeVisible({ timeout: 90_000 })
  await page.getByRole('button', { name: 'Grade' }).click()
  await expect(page.getByRole('region', { name: 'Grade' })).toContainText('Score: 90 / 100')
  await page.getByText('Reference solution').click()
  await expect(page.locator('details pre')).toHaveText(problem.reference_solution)

  await page.getByRole('link', { name: 'Coding problems' }).click()
  await expect(row).toContainText('Last score 90')
  await page.reload()
  await expect(row).toContainText('Last score 90')
  await expect(page.getByRole('button', { name: `Resume ${title}` })).toHaveCount(0)
})
