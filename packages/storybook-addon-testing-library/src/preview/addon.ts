/** What 'storybook-addon-testing-library' is in `storybook dev` (see index.ts) */
/**
 * A preview addon is its annotations. Only the type is imported: Vite would find 'storybook/internal/csf' as a new
 * dependency when the preview loads, and reload it.
 */
import type { PreviewAddon } from 'storybook/internal/csf';

import * as annotations from './preview.ts';

export default (): PreviewAddon => annotations;
