import { cliLogin, cliLogout } from './cli-auth.ts';
import type { Runtime } from '../runtime/runtime.ts';
import type { Callbacks } from '../runtime/contract.ts';

export type CommandOptions = {
  command: 'ask' | 'login' | 'logout';
  provider?: string;
  model?: string;
  prompt?: string;
  resume?: string;
  permission?: string;
};

export async function runCommand(runtime: Runtime, config: CommandOptions, signal: AbortSignal) {
  // `login`/`logout` reuse the TUI's auth flows (auth-flow.ts) through a
  // terminal host, so both entry points share one auth path.
  if (config.command === 'login') {
    await cliLogin(runtime, config.provider, signal);
    return;
  }
  if (config.command === 'logout') {
    await cliLogout(runtime, config.provider);
    return;
  }
  if (!config.provider) throw new Error('Choose a provider with --provider before using ask.');
  if (!config.model) throw new Error('Choose a model with --model before using ask.');
  if (!config.prompt?.trim()) throw new Error('Provide a prompt as an argument or through stdin.');
  let interactionError: Error | undefined;
  const stopForInteraction = (message: string) => {
    interactionError = new Error(message);
    void runtime.cancel().catch((err: unknown) => {
      console.error('Failed to cancel runtime:', err);
    });
  };
  try {
    await runtime.open(
      { provider: config.provider, model: config.model },
      askCallbacks(config, stopForInteraction)
    );
    if (config.permission) await runtime.choices('permissions', config.permission);
    const result = await runtime.run(config.prompt, undefined, [], {
      commands: false,
      authenticate: false,
    });
    if (interactionError) throw interactionError;
    if (result.finishReason !== 'completed')
      throw new Error(result.finalResponse || `Request ${result.finishReason}.`);
    process.stdout.write(result.finalResponse + (result.finalResponse.endsWith('\n') ? '' : '\n'));
  } finally {
    await runtime.close();
  }
}

/** Ask-mode callbacks: every interactive prompt fails the run instead of blocking. */
function askCallbacks(
  config: CommandOptions,
  stopForInteraction: (message: string) => void
): Callbacks {
  return {
    resume: config.resume,
    onAuth: async () => {
      throw new Error(`Login required. Run dspi login ${config.provider} in a terminal first.`);
    },
    onApproval: async () => {
      stopForInteraction(
        'Approval is required. Set an appropriate --permission preset before using ask.'
      );
      return { outcome: 'rejected' };
    },
    onUserQuestion: async () => {
      stopForInteraction('Interactive questions are unavailable in ask mode.');
      return { cancelled: true };
    },
  };
}
