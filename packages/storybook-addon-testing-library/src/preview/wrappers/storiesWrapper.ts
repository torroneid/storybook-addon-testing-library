/**
 * Used on the exports of a stories file when a spec file imports it in Storybook.
 * A CSF Next story (`meta.story()`) is used as it is, without composeStories, so its run() and play() become
 * pausable steps here. Everything else a stories file exports is passed on untouched.
 */
import { logSettledStep, pausableStep } from '../steps.ts';

type AnyFunction = (...args: unknown[]) => unknown;

type FactoryStory = {
  _tag: 'Story';
  /** What React renders for the story. Storybook calls every one of them "Unnamed Story". */
  Component?: unknown;
  run: AnyFunction;
  play?: unknown;
  extend: (input: unknown) => FactoryStory;
};

// On globalThis, like the step controller (see steps.ts), so the wrapper around @testing-library/react finds the names
const g = globalThis as typeof globalThis & { __TESTING_LIBRARY_ADDON_STORY_COMPONENTS__?: WeakMap<object, string> };
const componentNames = (g.__TESTING_LIBRARY_ADDON_STORY_COMPONENTS__ ??= new WeakMap());

/** 'Default.Component' for the component of a story that a spec file imported, so a render step can name it */
export const storyComponentName = (component: unknown) =>
  typeof component === 'function' ? componentNames.get(component) : undefined;

const isFactoryStory = (value: unknown): value is FactoryStory =>
  typeof value === 'object' && value !== null && (value as { _tag?: unknown })._tag === 'Story';

/**
 * A copy of the story with its own properties, so it is still a story to Storybook, and can be spread and spied on
 * (vi.spyOn(Default, 'run')) like the story itself.
 */
const wrapFactoryStory = (story: FactoryStory, name: string): FactoryStory => {
  const step = (method: string, fn: AnyFunction) => {
    const label = () => `${name}.${method}()`;
    // A play function that is not async returns and throws as it does on the story, so it is logged and not paused
    const wrapped =
      fn.constructor.name === 'AsyncFunction'
        ? (...args: unknown[]) => pausableStep(label, undefined, async () => fn.apply(story, args))
        : (...args: unknown[]) => logSettledStep(label, () => fn.apply(story, args));
    // Storybook reads the source of a play function to see whether it takes mount, also when another story
    // reuses it (play: Other.play)
    wrapped.toString = () => fn.toString();
    return wrapped as AnyFunction;
  };
  const play = story.play;
  if (typeof story.Component === 'function') {
    componentNames.set(story.Component, `${name}.Component`);
  }
  const replaced = (value: unknown) => ({ value, enumerable: true, writable: true, configurable: true });
  return Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(story),
      run: replaced(step('run', story.run)),
      play: replaced(typeof play === 'function' ? step('play', play as AnyFunction) : play),
      extend: replaced((input: unknown) => wrapFactoryStory(story.extend(input), name)),
    },
  ) as FactoryStory;
};

export const wrapStoryExport = <T>(value: T, name: string): T =>
  isFactoryStory(value) ? (wrapFactoryStory(value, name) as T) : value;
