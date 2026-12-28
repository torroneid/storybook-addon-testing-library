import { definePreview } from '@storybook/react-vite';
import addonTestingLibrary from 'storybook-addon-testing-library';

export default definePreview({
  addons: [addonTestingLibrary()],
  decorators: [
    Story => (
      <div style={{ fontFamily: 'system-ui, sans-serif', padding: 16 }}>
        <Story />
      </div>
    ),
  ],
});
