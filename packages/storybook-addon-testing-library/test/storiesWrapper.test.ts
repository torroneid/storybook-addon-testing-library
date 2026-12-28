// @vitest-environment jsdom
import { definePreview } from '@storybook/react-vite';
import { cleanup, screen } from '@testing-library/react';
import React from 'react';
import { isStory } from 'storybook/internal/csf';
import { Channel } from 'storybook/internal/channels';
import { addons } from 'storybook/preview-api';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { endTestSteps, lastStep, startTestSteps } from '../src/preview/steps.ts';
import { storyComponentName, wrapStoryExport } from '../src/preview/wrappers/storiesWrapper.ts';
import { STEP, type StepInfo } from '../src/shared/types.ts';

const Greeting = ({ name = 'world' }: { name?: string }) => React.createElement('p', null, `Hello ${name}`);

const preview = definePreview({ addons: [] });
const meta = preview.meta({ component: Greeting });
const Default = meta.story();

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('wrapStoryExport', () => {
  it('keeps a CSF Next story a story, with its own component', () => {
    const wrapped = wrapStoryExport(Default, 'Default');

    expect(wrapped).not.toBe(Default);
    expect(isStory(wrapped)).toBe(true);
    expect(wrapped.Component).toBe(Default.Component);
    expect(wrapped.composed.id).toBe(Default.composed.id);
    expect(storyComponentName(wrapped.Component)).toBe('Default.Component');
  });

  it('runs the story', async () => {
    await wrapStoryExport(Default, 'Default').run();

    expect(screen.getByText('Hello world')).toBeTruthy();
  });

  it('wraps the stories made with extend', async () => {
    const Named = wrapStoryExport(Default, 'Default').extend({ args: { name: 'Ada' } });

    await Named.run();

    expect(screen.getByText('Hello Ada')).toBeTruthy();
  });

  it('lets another story reuse a play function that takes mount', async () => {
    const Mounted = meta.story({
      play: async ({ mount }) => {
        await mount();
      },
    });
    const wrapped = wrapStoryExport(Mounted, 'Mounted');

    expect(String(wrapped.play)).toBe(String(Mounted.play));
    await wrapStoryExport(Default, 'Default').extend({ play: wrapped.play }).run();

    expect(screen.getByText('Hello world')).toBeTruthy();
  });

  it('keeps a play function that is not async returning and throwing at once', () => {
    const Throwing = meta.story({
      play: () => {
        throw new Error('thrown at once');
      },
    });
    const wrapped = wrapStoryExport(Throwing, 'Throwing');

    expect(() => (wrapped.play as () => void)()).toThrow('thrown at once');
  });

  it('reports a play function that is not async by the promise it returns', async () => {
    const channel = new Channel({});
    addons.setChannel(channel);
    const statuses: string[] = [];
    channel.on(STEP, (step: StepInfo) => statuses.push(`${step.label} ${step.status}`));
    const play = (story: unknown) => (story as { play: () => Promise<void> }).play();
    const Resolving = wrapStoryExport(meta.story({ play: () => Promise.resolve() }), 'Resolving');
    const Rejecting = wrapStoryExport(meta.story({ play: () => Promise.reject(new Error('rejected')) }), 'Rejecting');

    startTestSteps('test');
    try {
      await play(Resolving);
      expect(lastStep()?.failed).toBe(false);
      await expect(play(Rejecting)).rejects.toThrow('rejected');
      expect(lastStep()?.failed).toBe(true);
    } finally {
      endTestSteps();
    }

    expect(statuses).toEqual([
      'Resolving.play() running',
      'Resolving.play() ok',
      'Rejecting.play() running',
      'Rejecting.play() failed',
    ]);
  });

  it('can be spied on and spread, like the story itself', async () => {
    const wrapped = wrapStoryExport(Default, 'Default');
    const run = vi.spyOn(wrapped, 'run').mockResolvedValue(undefined);

    await wrapped.run();
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Hello world')).toBeNull();

    run.mockRestore();
    await wrapped.run();
    expect(screen.getByText('Hello world')).toBeTruthy();

    const copy = { ...wrapped };
    expect(isStory(copy)).toBe(true);
    expect(copy.Component).toBe(Default.Component);
    expect(copy.meta).toBe(Default.meta);
  });

  it('passes on everything that is not a CSF Next story', () => {
    const csf3Story = { args: { name: 'Ada' } };
    const csf3Meta = { component: Greeting };

    expect(wrapStoryExport(csf3Story, 'Named')).toBe(csf3Story);
    expect(wrapStoryExport(csf3Meta, 'default')).toBe(csf3Meta);
    expect(wrapStoryExport(undefined, 'missing')).toBeUndefined();
  });
});
