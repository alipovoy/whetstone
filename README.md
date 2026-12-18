# Whetstone

Interview practice in the browser: Python coding problems with tests, and timed quizzes.

Works without AI and without any key. AI guidance — generation, grading, tutoring, mock interviews — is a later, optional layer.

**Status:** v0.4. Live at <https://alipovoy.github.io/whetstone/>, and runs as your own claude.ai
artifact (see [Deploy your own copy](#deploy-your-own-copy)).

- Coding problems: write Python, run the visible tests, take up to three hints, then grade against
  hidden tests. A setting hides a problem's concepts until you solve it or open a hint, so you
  practice spotting the technique.
- Quizzes: single- and multiple-choice questions on the topics and concepts you pick, with or without
  a time limit.
- Weak areas: Reports → Concepts marks each concept weak, developing or strong from the average of
  your last 5 counted results, coding and quizzes apart. A grade within the practice window of
  opening the problem's reference solution, or of your last counted grade on it, is practice and
  doesn't count; so is a quiz question answered again within it. The window is 3 days by default,
  set in Settings → Practice.
- Reports: graded attempts, past quizzes, and each quiz's score by concept.
- Topics: built-in topics can be switched off, and you can add your own.
- New problems and questions: copy a prompt into any AI chat and paste its answer back; the app
  checks it before adding.
- Your data: export everything to a file and import it into another browser. An import adds what is
  new, replaces only older copies, and runs new problems against their tests first. Reset brings
  back the built-in topics, with or without your history.
- Appearance: light, dark or as the system, in one of nine color schemes.

Python runs in your browser (Pyodide in a Web Worker). The site installs as an app and, after one
visit, works offline, Python included. Nothing is sent to a server: your topics, attempts and quizzes
are kept in this browser only, and clearing the site data removes them, so export them to keep a copy.
On claude.ai, your work is saved in claude.ai's storage, for you only.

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

Whetstone runs as a claude.ai artifact for one person, and your work is saved on claude.ai.

1. Download this repository (Code → Download ZIP) and unzip it.
2. Add the folder to a Claude chat and ask "Deploy Whetstone to claude.ai", or "Update Whetstone on
   claude.ai" for a newer version.
3. Open the link Claude gives you.

Behind the scenes, Claude builds the app, checks that the files it cannot read (Python's runtime and
the fonts) match the packages pinned in `package-lock.json`, and uploads the build. An update
replaces the files of the same artifact, so your saved work stays.

## License

[MIT](LICENSE)
