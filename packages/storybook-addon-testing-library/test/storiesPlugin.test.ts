import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { mockPlugin } from '../src/node/mockPlugin.ts';
import { storiesPlugin, storiesWrapperCode, storyExportNames } from '../src/node/storiesPlugin.ts';

const root = fileURLToPath(new URL('./fixtures/mockProject', import.meta.url));
const WRAPPER = '\0storybook-addon-testing-library/stories:';

describe('storyExportNames', () => {
  it('finds the exports that can be CSF Next stories', () => {
    const code = `
      export const Default = meta.story();
      export const Named = (Default.extend({ args: {} }) satisfies unknown);
      export const Csf3 = { args: {} };
      export let callCount = 0;
      export function hit() { callCount++; }
      const Local = meta.story();
      export default meta;
    `;

    expect(storyExportNames('/src/Button.stories.tsx', code)).toEqual(['Default', 'Named']);
  });
});

describe('storyExportNames in a .ts file', () => {
  it('reads <T> as a generic function, and not as JSX', () => {
    const code = `
      const id = <T>(x: T) => x;
      export const Default = meta.story();
    `;

    expect(storyExportNames('/src/Button.stories.ts', code)).toEqual(['Default']);
  });
});

describe('storiesWrapperCode', () => {
  it('wraps the stories and re-exports the rest, so they stay live bindings', () => {
    const code = storiesWrapperCode(
      '/src/Button.stories.tsx',
      { stories: ['Primary', 'Secondary'], hasDefault: true },
      '/addon/wrap.js',
    );

    expect(code).toBe(
      [
        'import * as __original from "/src/Button.stories.tsx";',
        'import { wrapStoryExport as __wrap } from "/addon/wrap.js";',
        'export * from "/src/Button.stories.tsx";',
        'export { default } from "/src/Button.stories.tsx";',
        'const __e0 = __wrap(__original["Primary"], "Primary");',
        'const __e1 = __wrap(__original["Secondary"], "Secondary");',
        'export { __e0 as "Primary", __e1 as "Secondary" };',
        '',
      ].join('\n'),
    );
  });

  it('has no default export when the stories file has none, as in CSF Next', () => {
    const code = storiesWrapperCode('/src/Button.stories.tsx', { stories: ['Primary'], hasDefault: false }, '/w.js');

    expect(code).not.toContain('default');
  });
});

describe('storiesPlugin', () => {
  let server: ViteDevServer;

  beforeAll(async () => {
    const specPatterns = ['**/*.mockspec.ts'];
    server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      server: { middlewareMode: true, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true, include: [] },
      // In the order of the preset
      plugins: [storiesPlugin(specPatterns), mockPlugin(specPatterns, [])],
    });
  });

  afterAll(() => server.close());

  const transform = async (url: string) =>
    (await server.environments.client.transformRequest(url).catch(() => undefined))?.code ?? '';

  it('gives a spec file the stories through a wrapper', async () => {
    const spec = await transform('/src/Thing.mockspec.ts');
    const wrapperUrl = spec.match(/from "(\/@id\/__x00__storybook-addon-testing-library\/stories:[^"]+)"/)?.[1];

    expect(wrapperUrl).toContain('Thing.stories.ts');
    const wrapper = await transform(wrapperUrl!.replace('/@id/__x00__', '\0'));
    expect(wrapper).toContain('__wrap(__original["Default"], "Default")');
    // callCount and hit are not stories, and reach the spec file as the live bindings of the stories file
    expect(wrapper).not.toContain('callCount');
    expect(wrapper).toMatch(/export \* from "[^"]*Thing\.stories\.ts"/);
  });

  it('does not read a file that no spec file imported as stories', async () => {
    // A wrapper id for a file that exists, which no import of a spec file led to
    const unknown = `${WRAPPER}${path.join(root, 'src/useThing.ts')}.js`;

    expect(await transform(unknown)).toBe('');
  });

  it('leaves a mocked stories file to the mock plugin', async () => {
    const spec = await transform('/src/Mocked.mockspec.ts');

    expect(spec).toContain(`key: ${JSON.stringify(path.join(root, 'src/Mocked.stories.ts'))}`);
    expect(spec).not.toContain('could not resolve');
    expect(spec).toContain('storybook-addon-testing-library/mock:');
    expect(spec).not.toContain('storybook-addon-testing-library/stories:');
  });
});
