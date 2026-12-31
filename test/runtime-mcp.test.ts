import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import { RuntimeMCP } from '../src/runtime/runtime-mcp.ts';

function makeCtx(overrides: Record<string, any> = {}): Context {
  const get = vi.fn((key: string) => {
    if (key === 'mcpManager') return overrides.mcpManager;
    return undefined;
  });
  return { get } as any;
}

function makeManager(): any {
  return {
    list: vi.fn((): any[] => []),
    register: vi.fn((): (() => void) => vi.fn()),
    watch: vi.fn(),
    restart: vi.fn((): Promise<void> => Promise.resolve()),
    probe: vi.fn((): Promise<any> => Promise.resolve({})),
    probeFromClient: vi.fn((): Promise<any> => Promise.resolve({})),
  };
}

describe('RuntimeMCP', () => {
  describe('constructor', () => {
    it('stores the context', () => {
      const ctx = makeCtx();
      const mcp = new RuntimeMCP(ctx);
      expect((mcp as any).ctx).toBe(ctx);
    });
  });

  describe('mcpManager getter', () => {
    it('returns the manager from ctx', () => {
      const manager = makeManager();
      const ctx = makeCtx({ mcpManager: manager });
      const mcp = new RuntimeMCP(ctx);
      expect(mcp.getManager()).toBe(manager);
    });

    it('throws when mcpManager unavailable', () => {
      const ctx = makeCtx({});
      const mcp = new RuntimeMCP(ctx);
      expect(() => mcp.getManager()).toThrow(
        'MCP manager unavailable; deferred plugins not attached yet'
      );
    });
  });

  describe('listMcpServers', () => {
    it('delegates to mcpManager.list()', () => {
      const manager = makeManager();
      manager.list.mockReturnValue([{ name: 'server-1' } as any]);
      const ctx = makeCtx({ mcpManager: manager });
      const mcp = new RuntimeMCP(ctx);
      const result = mcp.listMcpServers();
      expect(manager.list).toHaveBeenCalled();
      expect(result).toEqual([{ name: 'server-1' }]);
    });
  });

  describe('registerMcpServer', () => {
    it('delegates to mcpManager.register() and returns dispose', () => {
      const manager = makeManager();
      const dispose = vi.fn();
      manager.register.mockReturnValue(dispose);
      const ctx = makeCtx({ mcpManager: manager });
      const mcp = new RuntimeMCP(ctx);
      const entry = { command: 'node', args: ['server.js'] } as any;
      const result = mcp.registerMcpServer('test-server', entry);
      expect(manager.register).toHaveBeenCalledWith('test-server', entry);
      expect(result).toBe(dispose);
    });
  });

  describe('watchMcpServers', () => {
    it('delegates to mcpManager.watch()', () => {
      const manager = makeManager();
      const signal = new AbortController().signal;
      const iterable: any = {};
      manager.watch.mockReturnValue(iterable);
      const ctx = makeCtx({ mcpManager: manager });
      const mcp = new RuntimeMCP(ctx);
      const result = mcp.watchMcpServers(signal);
      expect(manager.watch).toHaveBeenCalledWith(signal);
      expect(result).toBe(iterable);
    });
  });

  describe('restartMcpServer', () => {
    it('delegates to mcpManager.restart()', async () => {
      const manager = makeManager();
      const ctx = makeCtx({ mcpManager: manager });
      const mcp = new RuntimeMCP(ctx);
      await mcp.restartMcpServer('test-server');
      expect(manager.restart).toHaveBeenCalledWith('test-server');
    });
  });

  describe('probeMcpServer', () => {
    it('delegates to mcpManager.probe()', async () => {
      const manager = makeManager();
      const expected = { status: 'ok' } as any;
      manager.probe.mockResolvedValue(expected);
      const ctx = makeCtx({ mcpManager: manager });
      const mcp = new RuntimeMCP(ctx);
      const result = await mcp.probeMcpServer('test-server');
      expect(manager.probe).toHaveBeenCalledWith('test-server', undefined);
      expect(result).toBe(expected);
    });

    it('passes options to mcpManager.probe()', async () => {
      const manager = makeManager();
      const options = { timeout: 5000 } as any;
      const ctx = makeCtx({ mcpManager: manager });
      const mcp = new RuntimeMCP(ctx);
      await mcp.probeMcpServer('test-server', options);
      expect(manager.probe).toHaveBeenCalledWith('test-server', options);
    });
  });

  describe('probeMcpServerFromClient', () => {
    it('delegates to mcpManager.probeFromClient()', async () => {
      const manager = makeManager();
      const signal = new AbortController().signal;
      const expected = { status: 'ok' } as any;
      manager.probeFromClient.mockResolvedValue(expected);
      const ctx = makeCtx({ mcpManager: manager });
      const mcp = new RuntimeMCP(ctx);
      const result = await mcp.probeMcpServerFromClient('test-server', signal);
      expect(manager.probeFromClient).toHaveBeenCalledWith('test-server', signal);
      expect(result).toBe(expected);
    });
  });
});
