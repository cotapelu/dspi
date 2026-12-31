import { describe, expect, it, vi } from 'vitest';
import { ensureProfile } from '../src/runtime/dsh-boot.ts';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import * as dshAppBoot from '@deepseek-ai/dsh-app-boot';
import * as fsPromises from 'node:fs/promises';
import * as fs from 'node:fs';

vi.mock('node:fs', () => ({
  existsSync: vi.fn(() => false),
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    access: vi.fn(),
    writeFile: vi.fn(),
  };
});

vi.mock('@deepseek-ai/dsh-home-paths', () => ({
  resolveDshHome: vi.fn(() => '/home/user/.dsh'),
}));

vi.mock('@deepseek-ai/dsh-app-boot', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@deepseek-ai/dsh-app-boot')>();
  return {
    ...actual,
    initProfile: vi.fn(),
    resolveProfileDir: vi.fn(
      (name: string, home?: string) => `${home ?? '/home/user/.dsh'}/${name}`
    ),
    loadProfile: vi.fn(),
    reportSkippedBundles: vi.fn(),
    readProfilePatches: vi.fn(() => []),
  };
});

const mockExistsSync = vi.mocked(fs.existsSync);
const mockInitProfile = vi.mocked(dshAppBoot.initProfile);
const mockResolveProfileDir = vi.mocked(dshAppBoot.resolveProfileDir);
const mockLoadProfile = vi.mocked(dshAppBoot.loadProfile);
const mockReportSkippedBundles = vi.mocked(dshAppBoot.reportSkippedBundles);
const mockReadProfilePatches = vi.mocked(dshAppBoot.readProfilePatches);
const mockAccess = vi.mocked(fsPromises.access);
const mockWriteFile = vi.mocked(fsPromises.writeFile);

const profile = {
  name: 'default',
  dir: '/home/user/.dsh/default',
  patchPath: '/home/user/.dsh/default/cordis.yml',
  patches: [],
  skippedBundles: [],
  layers: [
    {
      packageName: 'plugin-a',
      packageDir: '/home/user/.dsh/default/node_modules/plugin-a',
      patchPaths: [],
      patches: [],
    },
  ],
};

describe('ensureProfile', () => {
  beforeEach(() => {
    mockInitProfile.mockClear();
    mockResolveProfileDir.mockClear();
    mockResolveProfileDir.mockImplementation(
      (name: string, home?: string) => `${home ?? '/home/user/.dsh'}/${name}`
    );
    mockLoadProfile.mockClear();
    mockLoadProfile.mockReturnValue(profile);
    mockAccess.mockClear();
    mockAccess.mockRejectedValue(new Error('ENOENT'));
    mockWriteFile.mockClear();
    mockWriteFile.mockResolvedValue(undefined);
  });

  it('creates profile directory if package.json missing', () => {
    vi.mocked(resolveDshHome).mockReturnValue('/home/user/.dsh');
    const result = ensureProfile('default', ['plugin-a']);
    expect(mockInitProfile).toHaveBeenCalledWith('/home/user/.dsh/default', ['plugin-a']);
    expect(result).toBe('/home/user/.dsh/default');
  });

  it('skips init if package.json exists', () => {
    mockExistsSync.mockReturnValue(true);
    const result = ensureProfile('default', ['plugin-a']);
    expect(mockInitProfile).not.toHaveBeenCalled();
    expect(result).toBe('/home/user/.dsh/default');
  });

  it('uses custom home directory', () => {
    const result = ensureProfile('default', ['plugin-a'], '/custom/home');
    expect(mockResolveProfileDir).toHaveBeenCalledWith('default', '/custom/home');
    expect(result).toBe('/custom/home/default');
  });
});
