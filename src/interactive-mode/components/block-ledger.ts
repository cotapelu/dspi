/**
 * BlockLedger — the streaming Markdown ledger, split out of
 * `assistant-message.ts` to keep that module under the file-size limit.
 *
 * Frozen committed blocks + one live tail `Markdown` instance; see the
 * component's module doc for the streaming rationale.
 */

import { Markdown, Marked, type Component } from '@earendil-works/pi-tui';
import { getMarkdownTheme } from '../theme/theme.ts';

export class BlockLedger {
  private committed = ''; // text frozen into `committedBlocks`
  private committedBlocks: Markdown[] = [];
  private tail: Markdown;
  private fullText = '';
  private lastLexerLen = 0; // throttle: only re-lex when text grew enough
  private readonly pad: number;
  private readonly frozenTheme: ReturnType<typeof getMarkdownTheme>;
  private readonly colorFn?: (text: string) => string;
  private readonly italic: boolean;
  private readonly transform?: (markdown: string, availableWidth: number) => string;

  constructor(
    pad: number,
    frozenTheme: ReturnType<typeof getMarkdownTheme>,
    tailTheme: ReturnType<typeof getMarkdownTheme>,
    colorFn?: (text: string) => string,
    italic = false,
    transform?: (markdown: string, availableWidth: number) => string
  ) {
    this.pad = pad;
    this.frozenTheme = frozenTheme;
    this.colorFn = colorFn;
    this.italic = italic;
    this.transform = transform;
    this.tail = this.makeMarkdown('', tailTheme);
  }

  private makeMarkdown(text: string, theme: ReturnType<typeof getMarkdownTheme>): Markdown {
    const style = this.colorFn
      ? { color: this.colorFn, bgColor: theme.defaultTextStyle?.bgColor, italic: this.italic }
      : {
          color: theme.defaultTextStyle?.color,
          bgColor: theme.defaultTextStyle?.bgColor,
          italic: this.italic,
        };
    const opts = this.transform ? { transform: this.transform } : undefined;
    return new Markdown(text, this.pad, 0, theme, style, opts);
  }

  /** Set the full accumulated text (called on every update). */
  setText(fullText: string): void {
    if (fullText === this.fullText) return; // nothing changed
    // Text shrank (reset / new message): discard frozen blocks.
    if (fullText.length < this.committed.length) {
      this.committed = '';
      this.committedBlocks = [];
      this.lastLexerLen = 0;
    }
    this.fullText = fullText;
    this.tryCommit();
    this.tail.setText(fullText.slice(this.committed.length));
  }

  private tryCommit(): void {
    const tail = this.fullText.slice(this.committed.length);
    if (tail.length < 8) return; // too short to form a block
    // Cheap gate: only run the lexer when there's a plausible block boundary
    // (blank line, fence, or enough new text since the last check).
    const hasBoundaryHint = /\n[ \t]*\n/.test(tail) || /\n```/.test(tail) || /\n~~~/.test(tail);
    if (!hasBoundaryHint && this.lastLexerLen === this.fullText.length) return;
    if (!hasBoundaryHint) {
      this.lastLexerLen = this.fullText.length;
      return;
    }
    this.lastLexerLen = this.fullText.length;

    // Lex only the uncommitted tail. The committed prefix ends at a complete
    // block boundary, so the lexer's state is neutral at the tail's start and
    // the blocks it returns are identical to the tail portion of a full-text lex
    // — at O(tail) instead of O(fullText) per boundary, which is what keeps
    // streaming a long message from becoming quadratic.
    const tokens = new Marked().lexer(tail);
    // Everything except the last token is a complete block.
    let committedInTail = 0;
    for (let i = 0; i < tokens.length - 1; i++) {
      committedInTail += tokens[i]!.raw.length;
    }
    const committedLen = this.committed.length + committedInTail;
    if (committedLen <= this.committed.length) return;

    const newBlockText = this.fullText.slice(this.committed.length, committedLen);
    this.committedBlocks.push(this.makeMarkdown(newBlockText, this.frozenTheme));
    this.committed = this.fullText.slice(0, committedLen);
  }

  /** All renderable pieces: frozen blocks + the live tail (if non-empty). */
  getComponents(): Component[] {
    const result: Component[] = [...this.committedBlocks];
    const remaining = this.fullText.slice(this.committed.length);
    if (remaining.trim()) result.push(this.tail);
    return result;
  }

  reset(): void {
    this.committed = '';
    this.committedBlocks = [];
    this.fullText = '';
    this.lastLexerLen = 0;
    this.tail.setText('');
  }
}
