import { Box, Container, Text, type Component } from '@earendil-works/pi-tui';
import { theme } from '../theme/theme.ts';

/**
 * BasePanel - A reusable base class for panels with consistent styling.
 * Eliminates duplication of DynamicBorder + header pattern across 22+ components.
 */
export interface BasePanelOptions {
  /** Panel title */
  title: string;
  /** Whether to show accent-colored border */
  accentBorder?: boolean;
  /** Custom border color function */
  borderColor?: (text: string) => string;
  /** Panel content (child components) */
  children?: Component[];
  /** Panel width (for internal Box) */
  width?: number;
}

export class BasePanel extends Box {
  private _title: string;
  private readonly _borderColor: (text: string) => string;
  private readonly _content: Container;

  constructor(options: BasePanelOptions) {
    const { title, accentBorder = true, borderColor, children = [], width = 0 } = options;

    const effectiveBorderColor =
      borderColor ?? (accentBorder ? (s: string) => theme.fg('accent', s) : (s: string) => s);

    super(width, 1, (t) => effectiveBorderColor(t));

    this._title = title;
    this._borderColor = effectiveBorderColor;
    this._content = new Container();

    // Add title
    this.addChild(new Text(this._borderColor(title), 1, 0));

    // Add children
    for (const child of children) {
      this._content.addChild(child);
    }
    this.addChild(this._content);
  }

  /** Get the content container for adding more children later */
  get content(): Container {
    return this._content;
  }

  /** Update the title */
  setTitle(title: string): void {
    this._title = title;
    // Title is the first child
    const titleChild = this.children[0];
    if (titleChild instanceof Text) {
      titleChild.setText(this._borderColor(title));
    }
  }
}

/**
 * Convenience function to create a standard panel with DynamicBorder-like styling
 * but without the overhead of creating a new DynamicBorder instance each time.
 */
export function createBasePanel(options: BasePanelOptions): BasePanel {
  return new BasePanel(options);
}
