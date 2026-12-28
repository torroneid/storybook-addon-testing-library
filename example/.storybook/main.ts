import { defineMain } from '@storybook/react-vite/node';

export default defineMain({
  stories: ['../src/**/*.stories.tsx'],
  addons: [
    {
      name: 'storybook-addon-testing-library',
      options: {
        // The same setup Vitest uses (see vite.config.ts)
        setupFiles: ['vitest-setup.ts'],
      },
    },
  ],
  framework: '@storybook/react-vite',
});
