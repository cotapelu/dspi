import type { Component, OverlayHandle } from '@earendil-works/pi-tui';

/**
 * Extension Dialog Stack
 *
 * Manages a stack of extension dialogs with push/pop/clear operations.
 * This provides a separate dialog stack for extensions that doesn't
 * interfere with the main app's panel stack.
 */
export interface ExtensionDialog {
  component: Component;
  blocked: boolean;
  handle: OverlayHandle;
}

export class ExtensionDialogStack {
  private dialogs: ExtensionDialog[] = [];

  /** Push a dialog onto the stack. */
  push(component: Component, blocked: boolean, handle: OverlayHandle): void {
    this.dialogs.push({ component, blocked, handle });
  }

  /** Pop the top dialog from the stack. */
  pop(component: Component): void {
    const index = this.dialogs.findIndex((d) => d.component === component);
    if (index >= 0) {
      this.dialogs.splice(index, 1);
    }
  }

  /** Get the top dialog without removing it. */
  getTop(): ExtensionDialog | undefined {
    return this.dialogs[this.dialogs.length - 1];
  }

  /** Clear all dialogs from the stack. */
  clear(): void {
    this.dialogs = [];
  }

  /** Get the current stack size. */
  get size(): number {
    return this.dialogs.length;
  }

  /** Check if the stack is empty. */
  get isEmpty(): boolean {
    return this.dialogs.length === 0;
  }

  /** Get all dialogs (for rendering). */
  getAll(): ExtensionDialog[] {
    return [...this.dialogs];
  }
}
