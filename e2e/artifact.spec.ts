import { expect, test, type Page } from '@playwright/test'
import { algorithms } from './content.ts'

const problem = algorithms.problems[0]
const title = problem.wordings[0].title

interface SavedFile {
  filename: string
  data: string
}

// The claude.ai host, as far as this build uses it: downloads saves what the page hands it, or
// fails with the error a test sets; db keeps one viewer's documents in localStorage, so they
// outlast a reload.
interface Host {
  error?: { code: string; message: string }
  asked: number
  saved: SavedFile[]
}
const hostOf = (page: Page) => page.evaluate(() => (window as unknown as { host: Host }).host)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const host: Host = { asked: 0, saved: [] }
    const downloads = {
      save: async (file: SavedFile) => {
        host.asked++
        if (host.error) throw host.error
        host.saved.push(file)
        return { status: 'saved' }
      },
    }
    const stored = (path: string) => {
      const text = localStorage.getItem(`db:${path}`)
      return {
        data: () => (text === null ? undefined : JSON.parse(text)),
        metadata: { fromCache: false },
      }
    }
    const doc = (path: string): unknown => ({
      get: async () => stored(path),
      set: async (data: unknown) => localStorage.setItem(`db:${path}`, JSON.stringify(data)),
      acquire: async () => ({ acquired: true }),
      onSnapshot: () => () => undefined,
      collection: (name: string) => ({
        get: async () => ({
          docs: Object.keys(localStorage)
            .filter((key) => key.startsWith(`db:${path}/${name}/`))
            .toSorted()
            .map((key) => stored(key.slice('db:'.length))),
          metadata: { fromCache: false },
        }),
        doc: (id: string) => doc(`${path}/${name}/${id}`),
      }),
    })
    const capabilities: Record<string, unknown> = {
      downloads,
      db: { doc },
      user: { id: async () => 'viewer', can: async () => true },
    }
    Object.assign(window, {
      host,
      claude: { use: async (name: string) => capabilities[name] ?? null },
    })
  })
  // The host lets no fetch reach the Pyodide CDN, so Python must come from the build.
  await page.route('https://cdn.jsdelivr.net/**', (route) => route.abort())
})

test('describes itself for claude.ai, after its title', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('title + meta[name="claude:search"]')).toHaveAttribute(
    'content',
    /^Interview practice: /,
  )
})

test('runs Python from its own files, keeps work in the host, and exports through it', async ({
  page,
}) => {
  await page.goto('./#/coding')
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

  await page.reload()
  await page.goto('./#/coding')
  await expect(page.getByRole('button', { name: `Resume ${title}` })).toBeVisible()
  const hostKeys = await page.evaluate(() => Object.keys(localStorage))
  expect(
    hostKeys.filter((key) => key.startsWith('db:data/users/viewer/whetstone/attempts/')),
  ).toHaveLength(1)

  await page.goto('./#/settings/data')
  await page.getByRole('button', { name: 'Export to a file' }).click()
  await expect.poll(async () => (await hostOf(page)).saved).toHaveLength(1)
  const [file] = (await hostOf(page)).saved
  expect(file.filename).toMatch(/^whetstone-\d{4}-\d{2}-\d{2}\.json$/)
  expect(JSON.parse(file.data).attempts).toHaveLength(1)
})

test('says why a file was not saved, and nothing when the viewer declines', async ({ page }) => {
  await page.goto('./#/settings/data')
  const fail = (error: Host['error']) =>
    page.evaluate(
      (e) => Object.assign((window as unknown as { host: Host }).host, { error: e }),
      error,
    )
  const exportButton = page.getByRole('button', { name: 'Export to a file' })

  await fail({ code: 'failed', message: 'The disk is full.' })
  await exportButton.click()
  await expect(page.getByText('The file was not saved: The disk is full.')).toBeVisible()

  await fail({ code: 'declined', message: 'The viewer declined.' })
  await exportButton.click()
  await expect.poll(async () => (await hostOf(page)).asked).toBe(2)
  await expect(page.getByText(/not saved/)).toHaveCount(0)
})
