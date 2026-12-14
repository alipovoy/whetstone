import '@fontsource-variable/atkinson-hyperlegible-next/index.css'
import '@fontsource-variable/atkinson-hyperlegible-mono/index.css'
// The Matrix and Cyberpunk schemes' faces; a browser downloads a face only when a page uses it.
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-400-italic.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import '@fontsource/departure-mono/latin-400.css'
import '@fontsource/rajdhani/latin-600.css'
import '@fontsource/rajdhani/latin-700.css'
import '@fontsource/chakra-petch/latin-400.css'
import '@fontsource/chakra-petch/latin-400-italic.css'
import '@fontsource/chakra-petch/latin-600.css'
import '@fontsource/chakra-petch/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-400-italic.css'
import '@fontsource/jetbrains-mono/latin-700.css'
import 'bootstrap/dist/css/bootstrap.min.css'
import './ui/app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createPyodideRunner } from './runner'
import { errorText } from './core/errors'
import { topicFromFile } from './core/topics'
import { openClaudeDatabase } from './storage/claudeDatabase'
import { App, type AppStorage } from './ui/App'
import { applyTheme } from './ui/theme'

applyTheme()

// A deploy replaces the files of the build an open tab uses, so a file it loads late is gone; the
// tab reloads for the new build. A browser may serve the old page for a while, so it does not
// reload again within a minute; offline, the file is missing for another reason.
const RELOADED_AT = 'whetstone-reloaded-at'
window.addEventListener('vite:preloadError', (event) => {
  if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < 60_000) return
  event.preventDefault()
  sessionStorage.setItem(RELOADED_AT, String(Date.now()))
  window.location.reload()
})

async function openStorage(): Promise<AppStorage> {
  try {
    // Imported here, so the artifact's build leaves out idb, which has effects on load.
    const store = await (TARGET === 'artifact'
      ? openClaudeDatabase(window.claude)
      : (await import('./storage/database')).openDatabase())
    const [attempts, topics, quizzes] = await Promise.all([
      store.attempts.all(),
      store.topics.all(),
      store.quizzes.all(),
    ])
    return {
      store,
      attempts: attempts.records,
      topics: topics.records,
      quizzes: quizzes.records,
      skipped: attempts.skipped + topics.skipped + quizzes.skipped,
    }
  } catch (error) {
    const { builtInTopics } = await import('./content')
    const now = Date.now()
    const topics = builtInTopics.map((file) => topicFromFile(file, now))
    return { store: null, attempts: [], topics, quizzes: [], skipped: 0, error: errorText(error) }
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App runner={createPyodideRunner()} storage={await openStorage()} />
  </StrictMode>,
)

if (TARGET === 'pages') {
  // Installable and offline: the worker keeps the build and Python. It starts after the app shows,
  // so its downloads do not slow the first load, and not in development, where files change on
  // every save. Without it the app still works online.
  if (import.meta.env.PROD && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('./sw.js').catch(() => undefined)
}
// Asks the browser not to evict saved work when space runs low.
navigator.storage?.persist?.().catch(() => undefined)
