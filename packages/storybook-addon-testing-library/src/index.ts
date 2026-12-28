/**
 * The addon for a preview that is written with definePreview (CSF Next), which lists its addons itself:
 *
 *   import addonTestingLibrary from 'storybook-addon-testing-library';
 *   export default definePreview({ addons: [addonTestingLibrary()] });
 *
 * Every stories file imports the preview, so this module is also loaded where the stories are used outside
 * Storybook: in Vitest, and in a static build. There the addon adds nothing. In `storybook dev` the preset replaces
 * this module with preview/addon.ts, which has the annotations that run the specs (see preset.ts).
 */
import type { PreviewAddon } from 'storybook/internal/csf';

export default (): PreviewAddon => ({});
