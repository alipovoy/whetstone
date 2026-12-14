# Whetstone

Interview practice in the browser: Python coding problems with tests, and timed quizzes.

Works without AI and without any key. AI guidance — generation, grading, tutoring, mock interviews — is a later, optional layer.

**Status:** v0.2. Live at <https://alipovoy.github.io/whetstone/>.

- Coding problems: write Python, run the visible tests, take up to three hints, then grade against
  hidden tests.
- Quizzes: single- and multiple-choice questions on the topics and concepts you pick, with or without
  a time limit.
- Reports: graded attempts, past quizzes, and each quiz's score by concept.
- Topics: built-in topics can be switched off, and you can add your own.
- New problems and questions: copy a prompt into any AI chat and paste its answer back; the app
  checks it before adding.
- Your data: export everything to a file and import it into another browser. An import adds what is
  new, replaces only older copies, and runs new problems against their tests first. Reset brings
  back the built-in topics, with or without your history.
- Appearance: light, dark or as the system, in one of nine colour schemes.

The site installs as an app and, after one visit, works offline, Python included. Python runs in
your browser (Pyodide in a Web Worker). Nothing is sent to a server. Your topics, attempts and
quizzes are kept in this browser only; clearing the site data removes them, so export them to keep a
copy.

Reference solutions and hidden tests are in this public repository. That is accepted: the app is for
self-practice.

## Development

Requires Node (version in `.node-version`) and Python 3.14, the version Pyodide uses.

```sh
npm ci
npm run dev                # local server
npm run lint               # oxlint and Prettier
npm run typecheck
npm test                   # unit tests, including the built-in problems run in Pyodide
npm run test:harness       # Python test harness under CPython
npx playwright install chromium   # once
npm run test:e2e           # browser tests against fresh builds of the site and the artifact
npm run build:artifact     # the claude.ai artifact, in dist-artifact
```

## Deploy your own copy

### GitHub Pages

1. Fork this repository.
2. In the fork's Actions tab, turn workflows on.
3. In Settings → Pages, set Source to GitHub Actions.
4. Run "Deploy to GitHub Pages" from the Actions tab, or push to `main`.

Each push to `main` runs the checks and deploys the site to `https://<owner>.github.io/<repository>/`.

### claude.ai

On claude.ai, Whetstone runs as an artifact for one person. Your work is kept in claude.ai's storage
instead of the browser. Python comes with the artifact, standard library only.

Download this repository's source, add the folder to a Claude chat that can run commands in it and
publish claude.ai artifacts, and ask it to publish Whetstone, or to update it to the new version.
The chat follows these steps:

1. Build: `npm ci`, then `npm run build:artifact`. The artifact is the `dist-artifact` folder.
2. Check the files that are not text: each must be byte-identical to a file in `node_modules`
   (Pyodide's `pyodide.asm.wasm`, and the fonts of the `@fontsource` packages). `npm ci` checked
   those packages against `package-lock.json`. Every other file is text built from this repository.
3. Publish every file of `dist-artifact` at its path in that folder, titled "Whetstone". To update,
   publish to the same artifact and replace its files: your saved work belongs to the artifact, and
   a new one starts empty. The artifact's id is not kept in the repository; find it among your
   artifacts by its title.
4. Declare the capabilities `db` and `user`, which keep your work, and `downloads`, which exports it
   to a file. A new artifact declares them after its first publish; an update declares any it is
   missing before it publishes.

Then open the artifact, solve a problem, reload, and check that your work is still there.

Each release is published to claude.ai this way and checked there: run a problem's tests, reload,
and export.

## Licence

[MIT](LICENSE)
