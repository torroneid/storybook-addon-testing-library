import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { analyzeSpecFile } from '../src/node/analyzeSpecFile.ts';
import { formatName } from '../src/preview/formatName.ts';
import { findStaticTest, matchesStaticTest } from '../src/shared/types.ts';

const example = (file: string) =>
  path.resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../example/src', file);

const summarize = (analysis: ReturnType<typeof analyzeSpecFile>) =>
  analysis.tests.map(test => ({
    name: test.name.map(part => part.text).join(' > '),
    stories: test.storyReferences.map(reference => `${path.basename(reference.storiesFile)}#${reference.exportName}`),
  }));

describe('analyzeSpecFile', () => {
  it('finds CSF Next stories that are imported by name, and used with .Component and .run()', () => {
    expect(summarize(analyzeSpecFile(example('Counter/Counter.spec.tsx')))).toEqual([
      { name: 'Counter > increments when clicked', stories: ['Counter.stories.tsx#Default'] },
      { name: 'Counter > shows %s clicks as "%s"', stories: ['Counter.stories.tsx#Default'] },
      { name: 'Counter > stops at the maximum', stories: ['Counter.stories.tsx#NearMax'] },
    ]);
  });

  it('finds stories used through composeStories, and follows helper functions and nested describes', () => {
    expect(summarize(analyzeSpecFile(example('LoginForm/LoginForm.spec.tsx')))).toEqual([
      { name: 'LoginForm > shows errors for an empty form', stories: ['LoginForm.stories.tsx#Default'] },
      { name: 'LoginForm > submits a filled in form', stories: ['LoginForm.stories.tsx#Filled'] },
      { name: 'LoginForm > password > requires at least 8 characters', stories: ['LoginForm.stories.tsx#Default'] },
    ]);
  });

  it('links every test to the stories of a helper that other helpers share', () => {
    const analysis = analyzeSpecFile(
      example('LoginForm/shared-helper.spec.tsx'),
      `
      import * as stories from './LoginForm.stories';
      const { Default } = composeStories(stories);
      const setup = () => render(<Default />);
      const login = async () => { setup(); };
      const logout = async () => { setup(); };
      const recursive = (depth: number) => (depth > 0 ? recursive(depth - 1) : setup());
      it('logs in and out', async () => { await login(); await logout(); });
      it('logs out', async () => { await logout(); });
      it('recurses', () => { recursive(2); });
      `,
    );
    expect(summarize(analysis)).toEqual([
      { name: 'logs in and out', stories: ['LoginForm.stories.tsx#Default'] },
      { name: 'logs out', stories: ['LoginForm.stories.tsx#Default'] },
      { name: 'recurses', stories: ['LoginForm.stories.tsx#Default'] },
    ]);
  });

  it('finds CSF Next stories through a namespace, an alias and extend, but not through a type import', () => {
    const analysis = analyzeSpecFile(
      example('LoginForm/csf-next.spec.tsx'),
      `
      import * as stories from './LoginForm.stories';
      import { Filled as WithValues } from './LoginForm.stories';
      import type { Default } from './LoginForm.stories';
      const Disabled = WithValues.extend({ args: { disabled: true } });
      it('renders a story of the namespace', () => { render(<stories.Default.Component />); });
      it('runs an aliased story', async () => { await WithValues.run(); });
      it('runs an extended story', async () => { await Disabled.run(); });
      it('only uses a type', () => { const story: typeof Default | undefined = undefined; });
      `,
    );
    expect(summarize(analysis)).toEqual([
      { name: 'renders a story of the namespace', stories: ['LoginForm.stories.tsx#Default'] },
      { name: 'runs an aliased story', stories: ['LoginForm.stories.tsx#Filled'] },
      { name: 'runs an extended story', stories: ['LoginForm.stories.tsx#Filled'] },
      { name: 'only uses a type', stories: [] },
    ]);
    expect(analysis.storiesFiles).toEqual([example('LoginForm/LoginForm.stories.tsx')]);
  });

  it('follows a variable that is a story', () => {
    const analysis = analyzeSpecFile(
      example('LoginForm/alias.spec.tsx'),
      `
      import * as stories from './LoginForm.stories';
      import { Filled } from './LoginForm.stories';
      const Base = Filled;
      const FromNamespace = stories.Default;
      it('runs a renamed story', async () => { await Base.run(); });
      it('runs a story of the namespace', async () => { await FromNamespace.run(); });
      `,
    );
    expect(summarize(analysis)).toEqual([
      { name: 'runs a renamed story', stories: ['LoginForm.stories.tsx#Filled'] },
      { name: 'runs a story of the namespace', stories: ['LoginForm.stories.tsx#Default'] },
    ]);
  });

  it('follows a function that is passed to it as it is', () => {
    const analysis = analyzeSpecFile(
      example('Counter/callback.spec.tsx'),
      `
      import { Default } from './Counter.stories';
      const runDefault = async () => Default.run();
      it('passes the function', runDefault);
      it('calls the function', () => runDefault());
      const options = { timeout: 1000 };
      it('passes options first', options, runDefault);
      `,
    );
    expect(summarize(analysis)).toEqual([
      { name: 'passes the function', stories: ['Counter.stories.tsx#Default'] },
      { name: 'calls the function', stories: ['Counter.stories.tsx#Default'] },
      { name: 'passes options first', stories: ['Counter.stories.tsx#Default'] },
    ]);
  });

  it('only counts a name that is the imported story', () => {
    const analysis = analyzeSpecFile(
      example('Counter/names.spec.tsx'),
      `
      import { Default, NearMax } from './Counter.stories';
      it('uses the type of another story', async () => { const story: typeof Default = NearMax; await story.run(); });
      it('declares the name itself', async () => { const Default = NearMax; await Default.run(); });
      it('has the name as a key', async () => { const all = { Default: NearMax }; await all.Default.run(); });
      it('uses the story in shorthand', async () => { const all = { Default }; await all.Default.run(); });
      `,
    );
    expect(summarize(analysis)).toEqual([
      { name: 'uses the type of another story', stories: ['Counter.stories.tsx#NearMax'] },
      { name: 'declares the name itself', stories: ['Counter.stories.tsx#NearMax'] },
      { name: 'has the name as a key', stories: ['Counter.stories.tsx#NearMax'] },
      { name: 'uses the story in shorthand', stories: ['Counter.stories.tsx#Default'] },
    ]);
  });

  it('reads a name as what the blocks and functions around its use declare', () => {
    const analysis = analyzeSpecFile(
      example('Counter/scopes.spec.tsx'),
      `
      import * as stories from './Counter.stories';
      import { Default, NearMax } from './Counter.stories';
      const setup = () => Default.run();
      it('uses the import next to a callback with that parameter', async () => {
        await Default.run();
        [1].forEach(Default => console.log(Default));
      });
      describe('with a variable of the describe', () => {
        const Default = NearMax;
        const setup = () => Default.run();
        it('runs the variable', () => Default.run());
        it('runs the helper of the describe', () => setup());
      });
      it('has a parameter named as the namespace', () => {
        [{ Default: 1 }].forEach(stories => console.log(stories.Default));
      });
      `,
    );
    expect(summarize(analysis)).toEqual([
      { name: 'uses the import next to a callback with that parameter', stories: ['Counter.stories.tsx#Default'] },
      { name: 'with a variable of the describe > runs the variable', stories: ['Counter.stories.tsx#NearMax'] },
      {
        name: 'with a variable of the describe > runs the helper of the describe',
        stories: ['Counter.stories.tsx#NearMax'],
      },
      { name: 'has a parameter named as the namespace', stories: [] },
    ]);
  });

  it('keeps a helper of the file apart from one a test declares with the same name', () => {
    const analysis = analyzeSpecFile(
      example('Counter/shadowed-helper.spec.tsx'),
      `
      import { Default, NearMax } from './Counter.stories';
      const setup = () => Default.run();
      it('declares its own helper', () => { const setup = () => NearMax.run(); return setup(); });
      it('has the name as a parameter and a key', () => { [1].forEach(setup => ({ setup: NearMax })); });
      it('uses the helper of the file', () => setup());
      `,
    );
    expect(summarize(analysis)).toEqual([
      { name: 'declares its own helper', stories: ['Counter.stories.tsx#NearMax'] },
      { name: 'has the name as a parameter and a key', stories: ['Counter.stories.tsx#NearMax'] },
      { name: 'uses the helper of the file', stories: ['Counter.stories.tsx#Default'] },
    ]);
  });

  it('keeps a composed story of a describe apart from an import with the same name', () => {
    const analysis = analyzeSpecFile(
      example('Counter/mixed.spec.tsx'),
      `
      import * as login from '../LoginForm/LoginForm.stories';
      import { Default } from './Counter.stories';
      describe('CSF 3', () => {
        const { Default } = composeStories(login);
        const all = composeStories(login);
        it('renders the composed story', () => { render(<Default />); });
        it('renders a story of the collection', () => { render(<all.Filled />); });
      });
      it('runs the imported story', () => Default.run());
      `,
    );
    expect(summarize(analysis)).toEqual([
      { name: 'CSF 3 > renders the composed story', stories: ['LoginForm.stories.tsx#Default'] },
      { name: 'CSF 3 > renders a story of the collection', stories: ['LoginForm.stories.tsx#Filled'] },
      { name: 'runs the imported story', stories: ['Counter.stories.tsx#Default'] },
    ]);
  });

  it('follows a method of a story that is passed to it', () => {
    const analysis = analyzeSpecFile(
      example('Counter/method.spec.tsx'),
      `
      import * as stories from './Counter.stories';
      import { Default } from './Counter.stories';
      const options = { timeout: 1000 };
      it('runs the import', Default.run);
      it('runs a story of the namespace', options, stories.NearMax.run);
      `,
    );
    expect(summarize(analysis)).toEqual([
      { name: 'runs the import', stories: ['Counter.stories.tsx#Default'] },
      { name: 'runs a story of the namespace', stories: ['Counter.stories.tsx#NearMax'] },
    ]);
  });

  it('reads a .ts file as TypeScript, where <T> starts a generic function', () => {
    const analysis = analyzeSpecFile(
      example('Counter/generic.spec.ts'),
      `
      import { Default } from './Counter.stories';
      const id = <T>(x: T) => x;
      it('runs', async () => { await id(Default).run(); });
      `,
    );
    expect(summarize(analysis)).toEqual([{ name: 'runs', stories: ['Counter.stories.tsx#Default'] }]);
  });

  it('finds a stories file that is imported with a .js extension', () => {
    const analysis = analyzeSpecFile(
      example('Counter/other-name.spec.tsx'),
      `
      import { Default } from './Counter.stories.js';
      it('runs', async () => { await Default.run(); });
      `,
    );
    expect(summarize(analysis)).toEqual([{ name: 'runs', stories: ['Counter.stories.tsx#Default'] }]);
    expect(analysis.storiesFiles).toEqual([example('Counter/Counter.stories.tsx')]);
  });

  it('does not count a stories file that is only imported for its types', () => {
    const analysis = analyzeSpecFile(
      example('Counter/types.spec.tsx'),
      `
      import { type Default } from '../LoginForm/LoginForm.stories';
      import type * as stories from '../TodoList/TodoList.stories';
      it('uses types', () => { const a: typeof Default | typeof stories.Empty | undefined = undefined; });
      `,
    );
    expect(analysis.storiesFiles).toEqual([]);
    expect(summarize(analysis)).toEqual([{ name: 'uses types', stories: [] }]);
  });

  it('understands hooks, describe.each and names that are not literals', () => {
    const analysis = analyzeSpecFile(
      '/tmp/x.spec.tsx',
      `
      import { composeStories } from '@storybook/react-vite';
      const stories = {};
      describe.each([['a'], ['b']])('group %s', () => {
        beforeEach(() => {});
        it.skip(Component.name, () => {});
        test.each\`a\${1}\`('template $a', () => {});
      });
      `,
    );
    expect(analysis.tests.map(test => ({ name: test.name, isTemplate: test.isTemplate }))).toEqual([
      {
        name: [
          { text: 'group %s', pattern: 'group .*?' },
          { text: 'Component.name', pattern: null },
        ],
        isTemplate: false,
      },
      {
        name: [
          { text: 'group %s', pattern: 'group .*?' },
          { text: 'template $a', pattern: 'template .*?' },
        ],
        isTemplate: true,
      },
    ]);
  });
});

describe('findStaticTest', () => {
  it('prefers a literal or template name over one that is not a literal', () => {
    const analysis = analyzeSpecFile(
      '/tmp/x.spec.tsx',
      `
      for (const c of cases) { it(c.name, () => {}); }
      it.each([])('case %s', () => {});
      it('specific', () => {});
      `,
    );
    const lineOf = (name: string) => findStaticTest(analysis.tests, [name])?.line;

    expect(lineOf('specific')).toBe(4);
    expect(lineOf('case 1')).toBe(3);
    expect(lineOf('anything else')).toBe(2);
  });
});

describe('names from .each', () => {
  it.each([
    { template: 'shows %s clicks as "%s"', args: [2, 'Value: 2'] },
    { template: 'formats $amount as $expected', args: [{ amount: 12345, expected: '12,345' }] },
    { template: 'row %# of %$: %d%%', args: [3.7] },
    { template: 'object %o and %j', args: [{ a: 1 }, [1, 2]] },
  ])('the static pattern for "$template" matches the formatted name', ({ template, args }) => {
    const analysis = analyzeSpecFile('/tmp/x.spec.tsx', `it.each([])(${JSON.stringify(template)}, () => {});`);
    const formatted = formatName(template, args, 0);

    expect(formatted).not.toContain('%s');
    expect(matchesStaticTest(analysis.tests[0]!, [formatted])).toBe(true);
  });

  it('formats names the way Vitest does', () => {
    expect(formatName('shows %s clicks as "%s"', [2, 'Value: 2'], 0)).toBe('shows 2 clicks as "Value: 2"');
    expect(formatName('$amount becomes $expected', [{ amount: 12345, expected: '12,345' }], 0)).toBe(
      '12345 becomes 12,345',
    );
    expect(formatName('%# and %$ and 100%%', [], 4)).toBe('4 and 5 and 100%');
  });
});
