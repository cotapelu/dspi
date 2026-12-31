import { describe, expect, it, vi } from 'vitest';
import { createShellParts } from '../src/interactive-mode/ui-shell.ts';

function makeRuntime(): any {
  return {
    session: { id: 'sess-1' },
    ctx: {
      get: vi.fn(),
      workingDirectory: {
        ensure: vi.fn(),
        set: vi.fn(),
      },
    },
  };
}

describe('createShellParts', () => {
  const ctx = {
    get: vi.fn(),
    workingDirectory: {
      ensure: vi.fn(),
      set: vi.fn(),
    },
  } as any;

  const query = {
    listSessions: vi.fn(),
    readSession: vi.fn(),
    readTitleSnapshots: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    ctx.get.mockImplementation((key: string) => {
      if (key === 'sessionQuery') return query;
      return undefined;
    });
  });

  it('creates shell parts with all required fields', () => {
    const runtime = { session: { id: 'sess-1' }, ctx } as any;
    const options = { provider: 'p-1', model: 'm-1', cwd: '/cwd' } as any;
    const initial = { provider: 'p-1', model: 'm-1' };

    const shellParts = createShellParts(options, initial, runtime);

    expect(shellParts).toBeDefined();
    expect(shellParts.tui).toBeDefined();
    expect(shellParts.core).toBeDefined();
    expect(shellParts.editor).toBeDefined();
    expect(shellParts.editorTheme).toBeDefined();
    expect(shellParts.themeController).toBeDefined();
    expect(shellParts.st).toBeDefined();
    expect(shellParts.footerSession).toBeDefined();
    expect(shellParts.footerHost).toBeDefined();
    expect(shellParts.layout).toBeDefined();
  });
});
