/**
 * Extension Terminal Input Listeners
 *
 * Allows extensions to register listeners for raw terminal input.
 * Useful for extensions that need to handle keyboard shortcuts or
 * raw input that the main editor doesn't consume.
 * Ported from pi-coding-agent's `extension-terminal-input.js`.
 */

type TerminalInputHandler = (data: string) => boolean;

const terminalInputHandlers: TerminalInputHandler[] = [];

/**
 * Add a terminal input listener for extensions.
 * The handler returns true if it consumed the input, false otherwise.
 * Handlers are called in registration order until one returns true.
 *
 * @param handler - Function to handle terminal input
 * @returns Function to remove the listener
 */
export function addExtensionTerminalInputListener(handler: TerminalInputHandler): () => void {
  terminalInputHandlers.push(handler);
  return () => {
    const index = terminalInputHandlers.indexOf(handler);
    if (index >= 0) {
      terminalInputHandlers.splice(index, 1);
    }
  };
}

/**
 * Rebind all terminal input listeners.
 * This is called when the keybindings configuration changes.
 */
export function rebindExtensionTerminalInputListeners(): void {
  // The handlers themselves don't need rebinding, but this function
  // exists for API compatibility with pi-coding-agent.
}

/**
 * Clear all extension terminal input listeners.
 */
export function clearExtensionTerminalInputListeners(): void {
  terminalInputHandlers.length = 0;
}

/**
 * Dispatch terminal input to all registered extension handlers.
 * Returns true if any handler consumed the input.
 *
 * @param data - Raw terminal input data
 * @returns true if input was consumed by an extension
 */
export function dispatchExtensionTerminalInput(data: string): boolean {
  for (const handler of terminalInputHandlers) {
    try {
      if (handler(data) === true) {
        return true;
      }
    } catch (error) {
      // A broken extension handler must not break the main input loop
      console.error('Extension terminal input handler error:', error);
    }
  }
  return false;
}
