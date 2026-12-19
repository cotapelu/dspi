/**
 * Runtime MCP — extracted from Runtime class.
 * Handles MCP server management.
 */

import type { Context } from '@deepseek-ai/cordis';
import McpServerManager from '@deepseek-ai/dsh-mcp-manager';
import type { McpManagedServerView, McpServerRegistration } from '@deepseek-ai/dsh-mcp-manager';
import type { McpProbeOptions, McpProbeResult } from '@deepseek-ai/dsh-mcp-client';

export class RuntimeMCP {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get mcpManager(): McpServerManager {
    const svc = this.ctx.get('mcpManager');
    if (!svc) throw new Error('MCP manager unavailable; deferred plugins not attached yet');
    return svc as McpServerManager;
  }

  /** Expose the raw manager for getters that need it. */
  getManager(): McpServerManager {
    return this.mcpManager;
  }

  /** List all managed MCP servers. */
  listMcpServers(): McpManagedServerView[] {
    return this.mcpManager.list();
  }

  /** Register a new MCP server (plugin lifetime). */
  registerMcpServer(name: string, entry: McpServerRegistration): () => void {
    return this.mcpManager.register(name, entry);
  }

  /** Watch MCP server status changes. */
  watchMcpServers(signal: AbortSignal): AsyncIterable<McpManagedServerView[]> {
    return this.mcpManager.watch(signal);
  }

  /** Restart an MCP server. */
  async restartMcpServer(name: string): Promise<void> {
    return this.mcpManager.restart(name);
  }

  /** Probe an MCP server for management surface. */
  async probeMcpServer(name: string, options?: McpProbeOptions): Promise<McpProbeResult> {
    return this.mcpManager.probe(name, options);
  }

  /** Probe an MCP server from client. */
  async probeMcpServerFromClient(name: string, signal: AbortSignal): Promise<McpProbeResult> {
    return this.mcpManager.probeFromClient(name, signal);
  }
}
