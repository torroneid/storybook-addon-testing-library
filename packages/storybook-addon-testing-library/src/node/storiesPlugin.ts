/**
 * Spec files get the stories they import through a wrapper module, so that run() and play() on a CSF Next story
 * become pausable steps (see preview/wrappers/storiesWrapper.ts). Storybook itself, and every other file, gets the
 * stories file as it is.
 */
import fs from 'node:fs';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

import { cleanId, exportNames, isMockPluginResolve, scriptKind } from './mockPlugin.ts';
import { isSpecFile } from './specIndex.ts';

const PLUGIN_NAME = 'storybook-addon-testing-library:stories';
const WRAPPER_PREFIX = '\0storybook-addon-testing-library/stories:';
const WRAPPER_SUFFIX = '.js';
const STORIES_FILE = /\.stories(\.[cm]?[jt]sx?)?$/;
const RUNTIME = fileURLToPath(new URL('../preview/wrappers/storiesWrapper.js', import.meta.url));

const unwrap = (expression: ts.Expression): ts.Expression =>
  ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression) || ts.isParenthesizedExpression(expression)
    ? unwrap(expression.expression)
    : expression;

/**
 * The exports that can be CSF Next stories: `export const Name = meta.story(...)`, or any other call, such as
 * `Other.extend(...)`. A story exported another way is not wrapped, so its run() is not a step.
 */
export const storyExportNames = (file: string, code: string) => {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, false, scriptKind(file));
  return source.statements
    .filter(ts.isVariableStatement)
    .filter(
      statement =>
        statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword) &&
        (statement.declarationList.flags & ts.NodeFlags.Const) !== 0,
    )
    .flatMap(statement => [...statement.declarationList.declarations])
    .filter(d => ts.isIdentifier(d.name) && d.initializer && ts.isCallExpression(unwrap(d.initializer)))
    .map(d => (d.name as ts.Identifier).text);
};

/**
 * A module with the exports of a stories file. The ones that can be stories are passed through wrapStoryExport, and
 * the rest are re-exported as they are, so they stay live bindings.
 */
export const storiesWrapperCode = (
  storiesFile: string,
  { stories, hasDefault }: { stories: string[]; hasDefault: boolean },
  runtime = RUNTIME,
) =>
  [
    `import * as __original from ${JSON.stringify(storiesFile)};`,
    `import { wrapStoryExport as __wrap } from ${JSON.stringify(runtime)};`,
    // The exports below take precedence over the same names here
    `export * from ${JSON.stringify(storiesFile)};`,
    hasDefault ? `export { default } from ${JSON.stringify(storiesFile)};` : '',
    ...stories.map(
      (name, index) => `const __e${index} = __wrap(__original[${JSON.stringify(name)}], ${JSON.stringify(name)});`,
    ),
    stories.length > 0
      ? `export { ${stories.map((name, index) => `__e${index} as ${JSON.stringify(name)}`).join(', ')} };`
      : '',
    '',
  ].join('\n');

export const storiesPlugin = (specPatterns: string[]): Plugin => {
  const workingDir = process.cwd();
  /** Wrapper module id → the stories file, for the wrappers a spec file's import led to */
  const wrappers = new Map<string, string>();
  return {
    name: PLUGIN_NAME,
    enforce: 'pre',
    apply: 'serve',

    async resolveId(source, importer, options) {
      // The browser asks for the wrapper by its id
      if (source.startsWith(WRAPPER_PREFIX)) {
        return wrappers.has(source) ? source : undefined;
      }
      if (
        !importer ||
        (options as { scan?: boolean }).scan ||
        // vi.mock of a stories file: the mock plugin needs the file itself, and its proxy decides the exports
        isMockPluginResolve(options) ||
        importer.startsWith('\0') ||
        !STORIES_FILE.test(source) ||
        !isSpecFile(cleanId(importer), specPatterns, workingDir)
      ) {
        return undefined;
      }
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      // A stories file that some spec or setup file mocks comes as the mock plugin's proxy, for every spec file.
      // The proxy swaps its exports when a mock starts and ends, which a wrapper around it would not follow, so
      // such a file is left to the proxy: its stories run as they are, and run() and play() are not steps.
      if (!resolved || resolved.external || resolved.id.startsWith('\0')) {
        return undefined;
      }
      const storiesFile = cleanId(resolved.id);
      if (!fs.existsSync(storiesFile)) {
        return undefined;
      }
      const wrapperId = `${WRAPPER_PREFIX}${storiesFile}${WRAPPER_SUFFIX}`;
      wrappers.set(wrapperId, storiesFile);
      return wrapperId;
    },

    async load(id) {
      // Only the files a spec file imported as stories are read, never a path that just arrives in an id
      const storiesFile = wrappers.get(id);
      if (!storiesFile) {
        return undefined;
      }
      // The exports are read from the file, so the wrapper has to be made again when it changes
      this.addWatchFile(storiesFile);
      const code = fs.readFileSync(storiesFile, 'utf8');
      const names = await exportNames(storiesFile, code, async (from, importer) => {
        const resolved = await this.resolve(from, importer, { skipSelf: true });
        return resolved && !resolved.external ? cleanId(resolved.id) : undefined;
      });
      return storiesWrapperCode(storiesFile, {
        stories: storyExportNames(storiesFile, code),
        hasDefault: names.has('default'),
      });
    },
  };
};
