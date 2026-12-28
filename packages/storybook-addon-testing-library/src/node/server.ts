import fs from 'node:fs';
import path from 'node:path';
import type { Channel } from 'storybook/internal/channels';
import { logger } from 'storybook/internal/node-logger';
import type { Options } from 'storybook/internal/types';

import { ADDON_ID, SPEC_INDEX, SPEC_INDEX_REQUEST, type SpecFile, type SpecIndexState } from '../shared/types.ts';
import {
  analyzeAndLinkSpecFile,
  findPackageRoot,
  findSpecFiles,
  createStoryLookup,
  type StoryLookup,
  toRelativePath,
} from './specIndex.ts';

export const DEFAULT_SPEC_PATTERNS = ['**/*.spec.{ts,tsx}', '**/*.test.{ts,tsx}'];

type StoryIndexGenerator = {
  getIndex: () => Promise<Parameters<typeof createStoryLookup>[0]>;
  onInvalidated: (listener: () => void) => void;
};

/**
 * Keeps an index of spec files and the stories their tests use, and shares it with the manager.
 */
export const startSpecIndex = async (channel: Channel, options: Options, specPatterns: string[]) => {
  const workingDir = process.cwd();
  const storyIndexGenerator = (await options.presets.apply('storyIndexGenerator')) as StoryIndexGenerator;

  let specFiles: SpecFile[] = [];
  const setSpecFiles = (updated: SpecFile[]) => {
    specFiles = updated;
    channel.emit(SPEC_INDEX, { specFiles } satisfies SpecIndexState);
  };
  // A manager that loads later missed the index that was sent when it was built
  channel.on(SPEC_INDEX_REQUEST, () => channel.emit(SPEC_INDEX, { specFiles } satisfies SpecIndexState));

  let storyLookup: StoryLookup = createStoryLookup({ entries: {} }, workingDir);
  const watchers = new Map<string, fs.FSWatcher>();

  const updateSpecFile = (absoluteFile: string) => {
    const file = toRelativePath(absoluteFile, workingDir);
    const created = fs.existsSync(absoluteFile)
      ? analyzeAndLinkSpecFile(absoluteFile, workingDir, storyLookup)
      : undefined;
    const others = specFiles.filter(specFile => specFile.file !== file);
    setSpecFiles(created ? [...others, created].sort((a, b) => a.file.localeCompare(b.file)) : others);
  };

  const watchSpecFiles = (packageRoots: string[]) => {
    for (const packageRoot of packageRoots.filter(root => !watchers.has(root))) {
      const pending = new Map<string, NodeJS.Timeout>();
      const watcher = fs.watch(packageRoot, { recursive: true }, (_event, fileName) => {
        if (!fileName || fileName.includes('node_modules') || !specPatterns.some(m => path.matchesGlob(fileName, m))) {
          return;
        }
        const absoluteFile = path.join(packageRoot, fileName);
        clearTimeout(pending.get(absoluteFile));
        pending.set(
          absoluteFile,
          setTimeout(() => {
            pending.delete(absoluteFile);
            updateSpecFile(absoluteFile);
          }, 200),
        );
      });
      watcher.on('error', error => {
        logger.warn(`${ADDON_ID}: stopped watching ${packageRoot} for spec files: ${error}`);
        watcher.close();
        watchers.delete(packageRoot);
      });
      watchers.set(packageRoot, watcher);
    }
  };

  const buildIndex = async () => {
    const storyIndex = await storyIndexGenerator.getIndex();
    storyLookup = createStoryLookup(storyIndex, workingDir);
    const packageRoots = [
      ...new Set(
        Object.values(storyIndex.entries)
          .filter(entry => entry.type === 'story')
          .map(entry => findPackageRoot(path.resolve(workingDir, entry.importPath), workingDir))
          .filter(root => root !== undefined),
      ),
    ];
    setSpecFiles(
      findSpecFiles(packageRoots, specPatterns)
        .map(file => analyzeAndLinkSpecFile(file, workingDir, storyLookup))
        .filter(specFile => specFile !== undefined),
    );
    watchSpecFiles(packageRoots);
  };

  // A failed index keeps the previous one; the error is logged, and Storybook itself keeps running
  const tryBuildIndex = () =>
    buildIndex().catch(error => logger.error(`${ADDON_ID}: could not index the spec files: ${error}`));

  let indexTimeout: NodeJS.Timeout | undefined;
  storyIndexGenerator.onInvalidated(() => {
    clearTimeout(indexTimeout);
    indexTimeout = setTimeout(tryBuildIndex, 500);
  });

  await tryBuildIndex();
};
