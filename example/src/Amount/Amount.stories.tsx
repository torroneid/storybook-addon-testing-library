import preview from '../../.storybook/preview';
import { Amount } from './Amount';

const meta = preview.meta({
  component: Amount,
  args: { amount: 1234567.89 },
});

export const Default = meta.story();

export const WithCurrency = meta.story({
  args: { currency: true },
});
