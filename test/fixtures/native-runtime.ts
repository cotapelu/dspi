import type { Context } from '@deepseek-ai/cordis';
import { Runtime } from '../../src/runtime/runtime.ts';
export const name = 'dspi-test';
export const inject = [
  'agents',
  'llm',
  'commands',
  'workingDirectory',
  'attachments',
  'sessionProjections',
  'authorization',
  'credentials',
  'userQuestions',
  'sessionTitle',
  'workspaceRegistry',
  'jobs',
  'fileReferences',
  'skills',
];
declare module '@deepseek-ai/cordis' {
  interface Context {
    dspiTest: Runtime;
  }
}
export function apply(ctx: Context) {
  const runtime = new Runtime(ctx, { cwd: process.env.TEST_WORKSPACE ?? process.cwd() });
  ctx.provide('dspiTest', runtime);
  ctx.effect(() => () => runtime.close());
}
