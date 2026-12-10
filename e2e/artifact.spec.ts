import { readdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { algorithms } from './content.ts'

const problem = algorithms.problems[0]
const title = problem.wordings[0].title

interface SavedFile {
  filename: string
  data: string
}

test.beforeEach(async ({ page }) => {
  // The claude.ai host, as far as this build uses it: downloads saves what the page hands it.
  await page.addInitScript(() => {
    const saved: SavedFile[] = []
    const downloads = {
      save: async (file: SavedFile) => {
        saved.push(file)
        return { status: 'saved' }
      },
    }
    Object.assign(window, {
      saved,
      claude: { use: async (name: string) => (name === 'downloads' ? downloads : null) },
    })
  })
  // The host lets no fetch reach the Pyodide CDN, so Python must come from the build.
  await page.route('https://cdn.jsdelivr.net/**', (route) => route.abort())
})

test('the build has no zip file, which claude.ai does not serve', () => {
  const files = readdirSync('dist-artifact', { recursive: true, encoding: 'utf8' })
  expect(files).toContain('pyodide/python_stdlib.json')
  expect(files.filter((name) => name.endsWith('.zip'))).toEqual([])
})

test('runs Python from its own files, and exports through the host', async ({ page }) => {
  await page.goto('./#/coding')
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0)
  await page.getByRole('button', { name: `Start ${title}` }).click()
  await expect(page.getByText('Python is ready')).toBeVisible({ timeout: 90_000 })

  const editor = page.getByRole('textbox', { name: 'Solution code' })
  const results = page.getByRole('region', { name: 'Test results' })
  const paste = async (code: string) => {
    await editor.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.insertText(code)
    await page.keyboard.press('Escape')
  }
  await paste(problem.reference_solution)
  await page.keyboard.press('ControlOrMeta+Enter')
  const visible = problem.visible_tests.length
  await expect(results).toContainText(`${visible} of ${visible} tests passed`)

  await paste(`import numpy\n${problem.reference_solution}`)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(results).toContainText(
    "No module named 'numpy'. Only Python's standard library is available here.",
  )

  await page.goto('./#/settings/data')
  await page.getByRole('button', { name: 'Export to a file' }).click()
  const savedFiles = () => page.evaluate(() => (window as unknown as { saved: SavedFile[] }).saved)
  await expect.poll(async () => (await savedFiles()).length).toBe(1)
  const saved = await savedFiles()
  expect(saved[0].filename).toMatch(/^whetstone-\d{4}-\d{2}-\d{2}\.json$/)
  expect(JSON.parse(saved[0].data).attempts).toHaveLength(1)
})
