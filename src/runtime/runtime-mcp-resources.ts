/**
 * Runtime MCP Resources — extracted from Runtime class.
 * Handles resource tools for MCP.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimeMcpResources {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get mcpResources(): import('./contract.ts').McpResourceRuntime {
    const svc = this.ctx.get('mcpResources');
    if (!svc) throw new Error('MCP resources unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').McpResourceRuntime;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').McpResourceRuntime {
    return this.mcpResources;
  }
}
