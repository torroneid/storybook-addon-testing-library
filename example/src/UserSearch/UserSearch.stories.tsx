import { expect, fn, userEvent, within } from 'storybook/test';

import preview from '../../.storybook/preview';
import { createFakeSearch } from './fakeUsers';
import { UserSearch } from './UserSearch';

const meta = preview.meta({
  component: UserSearch,
  args: {
    search: createFakeSearch(),
    onSelect: fn(),
  },
});

export const Default = meta.story();

/** Slow enough to see the spinner */
export const Slow = meta.story({
  args: { search: createFakeSearch({ delay: 1500 }) },
});

export const Failing = meta.story({
  args: { search: createFakeSearch({ fail: true }) },
});

/** A play function that a spec can run with SearchedForAda.run() and then continue from */
export const SearchedForAda = meta.story({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search users' }), 'ada');
    await expect(await canvas.findByRole('button', { name: /Ada Lovelace/ })).toBeInTheDocument();
  },
});
