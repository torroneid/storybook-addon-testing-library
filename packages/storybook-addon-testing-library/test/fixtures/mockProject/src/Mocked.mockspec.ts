import { vi } from 'vitest';

import { Default } from './Mocked.stories';

vi.mock('./Mocked.stories', () => ({ Default: 'mocked' }));

export const story = Default;
