# storybook-addon-testing-library

Run your existing [Testing Library](https://testing-library.com/) specs **inside the Storybook canvas**, listed under
the stories they use — and step through them one interaction at a time.

[![npm](https://img.shields.io/npm/v/storybook-addon-testing-library.svg)](https://www.npmjs.com/package/storybook-addon-testing-library)
[![license](https://img.shields.io/npm/l/storybook-addon-testing-library.svg)](LICENSE)

![The Tests panel listing the specs that use a story](docs/results.png)

Your `*.spec.tsx` files stay exactly as they are, and keep running in Vitest and in CI.

- **See the test run** in the canvas. What the test rendered stays there when it ends, so you can click around in it.
- **Step through it**, with the element the test is about to touch highlighted.

  ![A paused test, with the button it is about to click highlighted](docs/step-by-step.png)

- **See why it failed**: the kind of failure, the step it happened in, the line in your source with the code around it,
  and a shortcut that runs the test again and stops in Chrome DevTools just before the step that failed.
- **Look back** at any step. Every step keeps a DOM snapshot, so you can inspect the DOM at the assertion that
  failed — without re-running the test.

  ![The canvas showing a DOM snapshot from an earlier step](docs/snapshot.png)

## Install

```sh
npm install --save-dev storybook-addon-testing-library
```

```ts
// .storybook/main.ts
addons: [
  {
    name: 'storybook-addon-testing-library',
    options: { setupFiles: ['vitest-setup.ts'] },
  },
],
```

You need Storybook 11 or later with Vite, React 18 or later, and specs written with `@testing-library/react`. A test
is listed under a story when it uses that story: imported from the stories file with CSF Next, or through
`composeStories` with CSF 3. A preview written with `definePreview` also lists the addon in its `addons`. You do not
need Vitest browser mode, Playwright or any change to your tests.

The full documentation is in
[the addon's README](packages/storybook-addon-testing-library/README.md#storybook-addon-testing-library): what you
need, the setup file, options, and how tests are linked to stories.

## How it compares

None of these can run an ordinary Testing Library spec: the test has to be rewritten against Storybook's or Vitest's
own APIs first.

| Tool                                                                                                                | What it does                                                        | What it means for your specs                                                                              |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [Storybook play functions](packages/storybook-addon-testing-library/README.md#compared-to-storybook-play-functions) | One interaction flow per story, steppable in the Interactions panel | You must move the test into a play function and write it with `storybook/test` instead of Testing Library |
| [`@storybook/addon-vitest`](packages/storybook-addon-testing-library/README.md#compared-to-storybookaddon-vitest)   | Runs your **stories** as tests in a separate Vitest process         | Only stories are included; your spec files are neither listed nor runnable                                |
| [Vitest browser mode](packages/storybook-addon-testing-library/README.md#compared-to-vitest-browser-mode)           | A test runner with its own browser and UI                           | No stepping; the trace view records only `vitest/browser` calls, so a Testing Library spec traces empty   |

This addon replaces none of them. Your specs keep running in Vitest, and CI keeps working as it does today.

## This repository

| Path                                       | What it is                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| `packages/storybook-addon-testing-library` | The addon itself                                                        |
| `example`                                  | A small React app with components, stories and specs used to try it out |

```sh
npm install
npm run storybook   # builds the addon and opens the example on http://localhost:6006
npm test            # unit tests for the addon, and the example's specs in Vitest
npm run typecheck
npm run build
```

While working on the addon, run `npm run dev` in one terminal (TypeScript in watch mode) and
`npm run storybook -w example` in another. Changes to the manager UI need a Storybook restart; preview changes are
picked up by Vite.

### The example

| Component    | What its tests show                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Counter`    | CSF Next stories with `render(<Story.Component />)` and `Story.run()`, plus `it.each` with `%s`                                                              |
| `LoginForm`  | CSF 3 stories through `composeStories`, `vi.fn`, `userEvent.type`, a nested `describe`, `afterEach`, and a story used through a helper                       |
| `Amount`     | A spec that does not use the stories, linked by file name, and `it.each` with `$variable`                                                                    |
| `TodoList`   | A story rendered in `beforeEach`, `userEvent.setup()` with the keyboard, `within`, `describe.each`, `it.for` and `it.todo`                                   |
| `UserSearch` | An async search: `findBy*`, `waitFor`, `waitForElementToBeRemoved`, `act` with promises the test resolves, and `Story.run()` continuing from a play function |

## License

MIT © storybook-addon-testing-library contributors
