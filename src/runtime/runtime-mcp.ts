/**
 * Runtime MCP — extracted from Runtime class.
 * Handles MCP server management.
 */

import type { Context } from '@deepseek-ai/cordis';
import McpServerManager, {
  type McpManagedServerView,
  type McpServerRegistration,
} from '@deepseek-ai/dsh-mcp-manager';
import type { McpProbeOptions, McpProbeResult } from '@deepseek-ai/dsh-mcp-client';
import { validateNonEmptyString } from './runtime-validation.ts';
import { traceDelegateOperation } from './operation-trace.ts';

export class RuntimeMCP {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get mcpManager(): McpServerManager {
    const svc = this.ctx.get('mcpManager');
    if (!svc) throw new Error('MCP manager unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Expose the raw manager for getters that need it. */
  getManager(): McpServerManager {
    return this.mcpManager;
  }

  /** List all managed MCP servers. */
  listMcpServers(): McpManagedServerView[] {
    traceDelegateOperation('mcp', 'listMcpServers');
    return this.mcpManager.list();
  }

  /** Register a new MCP server (plugin lifetime). */
  registerMcpServer(name: string, entry: McpServerRegistration): () => void {
    validateNonEmptyString(name, 'name');
    traceDelegateOperation('mcp', 'registerMcpServer');
    return this.mcpManager.register(name, entry);
  }

  /** Watch MCP server status changes. */
  watchMcpServers(signal: AbortSignal): AsyncIterable<McpManagedServerView[]> {
    traceDelegateOperation('mcp', 'watchMcpServers');
    return this.mcpManager.watch(signal);
  }

  /** Restart an MCP server. */
  async restartMcpServer(name: string): Promise<void> {
    validateNonEmptyString(name, 'name');
    traceDelegateOperation('mcp', 'restartMcpServer');
    return this.mcpManager.restart(name);
  }

  /** Probe an MCP server for management surface. */
  async probeMcpServer(name: string, options?: McpProbeOptions): Promise<McpProbeResult> {
    validateNonEmptyString(name, 'name');
    traceDelegateOperation('mcp', 'probeMcpServer');
    return this.mcpManager.probe(name, options);
  }

  /** Probe an MCP server from client. */
  async probeMcpServerFromClient(name: string, signal: AbortSignal): Promise<McpProbeResult> {
    validateNonEmptyString(name, 'name');
    traceDelegateOperation('mcp', 'probeMcpServerFromClient');
    return this.mcpManager.probeFromClient(name, signal);
  }
}
