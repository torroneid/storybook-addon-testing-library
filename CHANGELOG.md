# Changelog

## 0.4.0

- Requires Storybook 11. Storybook 10.6 is served by version 0.3.
- CSF Next (CSF 4, `preview.meta()` and `meta.story()`): a test is listed under the stories it imports from a stories
  file and uses as they are, as in `render(<Default.Component />)` and `await Default.run()`. `run()` and `play()` on
  such a story are pausable steps. `composeStories` and `composeStory` work as before for CSF 3 stories.
- A preview written with `definePreview` lists the addon in its `addons`:
  `import addonTestingLibrary from 'storybook-addon-testing-library'` and `addons: [addonTestingLibrary()]`. Storybook
  leaves out the preview of an addon in `main.ts` for such a preview, and without this the specs cannot run. Storybook
  warns at startup when it is missing. Outside `storybook dev` the import adds nothing.
- The spec index reaches the manager over Storybook's channel. Storybook 11 no longer lets addons create a
  `UniversalStore`.
- Manager styles are imported from `storybook/theming/emotion`, where Storybook 11 has them.

## 0.3.0

- A failed test now puts a short error message, the source line, and expected and received values first. The full
  message, stack trace and steps can be expanded, and a failed result can be collapsed.
- New actions on a failed test: **Inspect DOM before failure** and **Back to live**, **Re-run test**, and **Copy error
  report**, which offers selectable text when clipboard access is unavailable.
- Report errors from teardown instead of losing them. Errors in `afterAll` and `onTestFailed` used to be swallowed, so
  a spec file that looked green can now show a failure. Each error keeps its original stack, and the remaining tests
  and cleanup still run.
- Apply the test timeout to `onTestFinished`, `onTestFailed` and cleanups returned from `beforeEach`.
- Fix `vi.mock` and related calls being found inside strings and JSX, where rewriting them could produce invalid
  JavaScript. The addon now finds them by parsing the file.

## 0.2.1

- Fix "cannot render when canvasElement is unset" when running tests after the same story was selected twice in quick
  succession. Storybook 10.6 can keep a render of the story that never got a canvas, and the addon remounted it when it
  hid the story. The addon now remounts only the renders that are in the canvas.
- Keep `userEvent.upload` from opening the browser's file picker. When a component clicks its file input itself, like
  a dropzone does, the click from the upload opened the file picker in the middle of the run. While tests run,
  `click()` and `showPicker()` on a file input now do nothing, as in jsdom.
- Fix `expect.any(...)` inside `expect.objectContaining(...)`, which never matched and showed `Any<sample>`.
  Storybook instruments the `expect` in `storybook/test` for the Interactions panel, and that replaced the `String` in
  `expect.any(String)` with a wrapper. The addon now uses the `expect` underneath, since it logs its own steps.

## 0.2.0

- `vi.mock`, `vi.doMock`, `vi.unmock`, `vi.hoisted`, `vi.importActual` and `vi.importMock` in specs and setup files.
  Imports of mocked modules go through proxy modules whose exports are swapped while the spec file runs.
- Fake timers: `vi.useFakeTimers`, `vi.useRealTimers`, `vi.advanceTimersByTime`, `vi.runAllTimers`,
  `vi.setSystemTime` and the rest, on `@sinonjs/fake-timers` like in Vitest

## 0.1.1-0

Prerelease that checks publishing to npm through trusted publishing. No changes to the addon.

## 0.1.0

First release.

- Run Testing Library specs in the Storybook canvas, listed under the stories they use
- Step through a test, with the element it acts on highlighted in the canvas
- DOM snapshots per step, so you can look at earlier steps without re-running the test
