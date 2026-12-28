import * as matchers from '@testing-library/jest-dom/matchers';
import { beforeAll, expect } from 'vitest';

// The stories get their decorators from the preview they are made with (preview.meta), and composeStories in
// LoginForm.spec.tsx, which is still CSF 3, uses the preview that was defined last
import preview from './.storybook/preview';

expect.extend(matchers);

beforeAll(preview.composed.beforeAll);
