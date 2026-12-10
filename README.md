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

## Licence

[MIT](LICENSE)
