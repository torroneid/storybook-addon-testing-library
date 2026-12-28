import preview from '../../.storybook/preview';
import { Counter } from './Counter';

const meta = preview.meta({
  component: Counter,
});

export const Default = meta.story();

export const NearMax = meta.story({
  args: {
    start: 4,
    max: 5,
  },
});
