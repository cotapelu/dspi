/**
 * Assistant Message Component
 *
 * Renders a completed assistant message: markdown text, thinking blocks that
 * toggle on click, and the stop reason (length / aborted / error).
 *
 * Streaming optimization: instead of re-parsing the entire accumulated answer
 * on every delta (O(n) per delta → O(n²) total), completed Markdown blocks
 * are "frozen" into separate `Markdown` instances that pi-tui caches forever
 * (WeakRef on `cachedTokens`/`blocks`/`blockHighlightedCode`), and only the
 * currently-incomplete block rides the live `tail` Markdown (O(block)).
 *
 * Block boundaries are detected with the SAME `Marked` tokenizer that pi-tui's
 * own `Markdown` uses (exported from pi-tui), so there is no second parser to
 * keep in sync — unlike an hand-rolled fence/math scanner.
 *
 * The message rides in a `Box` so padding and the card background are applied
 * once around the whole message instead of being repeated by every markdown
 * run inside it.
 */

import {
  Box,
  Container,
  Markdown,
  Marked,
  MouseRegion,
  type Component,
  Spacer,
  Text,
} from '@earendil-works/pi-tui';
import { getMarkdownTheme, theme } from '../theme/theme.ts';
import { createMarkdownTransform, type MarkdownTransformers } from './markdown-transform.ts';
import { createIncrementalHighlightCode } from '../stream-highlight.ts';
import { OSC133_ZONE_START, OSC133_ZONE_END, OSC133_ZONE_FINAL } from './osc.ts';
import { MESSAGE_PADDING_X, MESSAGE_PADDING_Y } from '../../utils/constants.ts';

interface MessageContent {
  type: 'text' | 'thinking' | 'toolCall';
  text?: string;
  thinking?: string;
}

interface AssistantMessage {
  content: MessageContent[];
  stopReason?: 'length' | 'aborted' | 'error';
  errorMessage?: string;
  messageId?: string;
  timestamp?: number;
}

/**
 * A reasoning region.
 *
 * The reasoning is the model's inner monologue, not the answer, so it is
 * recessed: a label naming the run, faint italic text, and a colour a shade
 * below the answer's. It deliberately has no background of its own — `Box`
 * only pads to the width it is given, so a nested zone inside the message card
 * would either wrap short of the card or overflow it, and neither reads as a
 * clean region. The card background is the only plane.
 */
class ThinkingBoundary extends Container {
  constructor(children: readonly Component[]) {
    super();
    for (const child of children) this.addChild(child);
  }
}

/**
 * BlockLedger — freezes completed Markdown blocks so pi-tui caches them forever.
 *
 * Given the full accumulated text on every update, it:
 *   1. Uses the SAME `Marked` tokenizer pi-tui ships to find where the last
 *      *complete* block ends (everything before the final token).
 *   2. Freezes each newly-completed block into its own `Markdown` instance.
 *      Because the source never changes, pi-tui's WeakRef caches
 *      (`cachedTokens`, `blocks`, `blockHighlightedCode`) keep it rendered
 *      and highlighted permanently — zero re-work on subsequent frames.
 *   3. Only the currently-incomplete tail rides `this.tail`, whose `setText`
 *      is O(block) instead of O(answer).
 *
 * No fence/math/latex scanner is reimplemented here: `Marked.lexer()` is the
 * authority, so boundaries can never drift out of sync with the renderer.
 */
class BlockLedger {
  private committed = ''; // text frozen into `committedBlocks`
  private committedBlocks: Markdown[] = [];
  private tail: Markdown;
  private fullText = '';
  private lastLexerLen = 0; // throttle: only re-lex when text grew enough
  private readonly pad: number;
  private readonly frozenTheme: ReturnType<typeof getMarkdownTheme>;
  private readonly tailTheme: ReturnType<typeof getMarkdownTheme>;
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
    this.tailTheme = tailTheme;
    this.colorFn = colorFn;
    this.italic = italic;
    this.transform = transform;
    this.tail = this.makeMarkdown('', tailTheme);
  }

  private makeMarkdown(text: string, theme: ReturnType<typeof getMarkdownTheme>): Markdown {
    const style = this.colorFn ? { color: this.colorFn, italic: this.italic } : undefined;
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
      committedInTail += tokens[i].raw.length;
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

export class AssistantMessageComponent extends Box {
  private contentContainer: Container;
  private hideThinkingBlock: boolean;
  private markdownTheme: ReturnType<typeof getMarkdownTheme>;
  private hiddenThinkingLabel: string;
  private outputPad: number;
  private lastMessage: AssistantMessage | undefined;
  private hasToolCalls = false;
  private isStreaming = false;
  private markdownTransformers: MarkdownTransformers;
  private messageId: string | undefined;
  private timestamp: number | undefined;
  private thinkingVisibilityOverrides = new Map<number, boolean>();
  /** One BlockLedger per content run, so streaming updates freeze completed blocks. */
  private ledgers: BlockLedger[] = [];
  /**
   * Zoned copy of the Box render, cached by the Box's own output identity.
   *
   * `Box.render()` returns its cached array unchanged on a cache hit, so the
   * OSC133 markers must go into a copy. Writing them into the array the Box
   * handed back mutated the cache itself, and every frame then stacked one
   * more layer of escape codes onto the same line — 24 bytes per frame per
   * message, forever, for the life of the session.
   */
  private zoneLines?: { source: readonly string[]; lines: string[] };
  /** One incremental highlighter per message so streaming code blocks don't re-tokenize from scratch. */
  private readonly incrementalHighlightCode = createIncrementalHighlightCode();

  constructor(
    message: AssistantMessage | undefined,
    hideThinkingBlock = false,
    markdownTheme = getMarkdownTheme(),
    hiddenThinkingLabel = '✻ Thought',
    outputPad = 1,
    markdownTransformers: MarkdownTransformers = [],
    messageId?: string,
    timestamp?: number
  ) {
    super(MESSAGE_PADDING_X, MESSAGE_PADDING_Y, (t) => theme.bg('assistantMessageBg', t));
    this.hideThinkingBlock = hideThinkingBlock;
    this.markdownTheme = markdownTheme;
    this.hiddenThinkingLabel = hiddenThinkingLabel;
    this.outputPad = outputPad;
    this.markdownTransformers = markdownTransformers;
    this.messageId = messageId;
    this.timestamp = timestamp;
    this.contentContainer = new Container();
    this.addChild(this.contentContainer);
    if (message !== undefined) this.updateContent(message);
  }

  invalidate(): void {
    super.invalidate();
    if (this.lastMessage !== undefined) this.updateContent(this.lastMessage);
  }

  setHideThinkingBlock(hide: boolean): void {
    this.hideThinkingBlock = hide;
    this.thinkingVisibilityOverrides.clear();
    if (this.lastMessage !== undefined) this.updateContent(this.lastMessage);
  }

  setHiddenThinkingLabel(label: string): void {
    this.hiddenThinkingLabel = label;
    if (this.lastMessage !== undefined) this.updateContent(this.lastMessage);
  }

  setOutputPad(padding: number): void {
    this.outputPad = padding;
    this.ledgers = [];
    if (this.lastMessage !== undefined) this.updateContent(this.lastMessage);
  }

  /** Theme variant whose `highlightCode` reuses the incremental highlighter, so streaming code blocks only re-tokenize their unstable tail. */
  private markdownThemeWithIncrementalHighlight(): ReturnType<typeof getMarkdownTheme> & {
    highlightCode?: (code: string, lang?: string) => string[];
  } {
    return {
      ...this.markdownTheme,
      highlightCode: (code: string, language?: string) =>
        this.incrementalHighlightCode.highlight(code, language),
    };
  }

  render(width: number): readonly string[] {
    const lines = super.render(width);
    if (this.hasToolCalls || lines.length === 0) return lines;
    // The Box pads above and below the content: mark the first and last content
    // row so a shell's semantic-zone parsing is not broken by an empty pad row.
    // `lines` is the Box's cached output — shared across frames — so the marked
    // copy is rebuilt only when that output actually changes, and the Box's
    // own cache is left untouched.
    if (this.zoneLines?.source !== lines) {
      const first = Math.min(MESSAGE_PADDING_Y, lines.length - 1);
      const last = Math.max(lines.length - 1 - MESSAGE_PADDING_Y, first);
      const zoned = [...lines];
      zoned[first] = OSC133_ZONE_START + zoned[first];
      zoned[last] = OSC133_ZONE_END + OSC133_ZONE_FINAL + zoned[last];
      this.zoneLines = { source: lines, lines: zoned };
    }
    return this.zoneLines.lines;
  }

  updateContent(message: AssistantMessage, isStreaming = this.isStreaming): void {
    this.lastMessage = message;
    this.isStreaming = isStreaming;
    this.contentContainer.clear();
    const previousLedgers = this.ledgers;
    this.ledgers = [];

    const incrementalTheme = this.markdownThemeWithIncrementalHighlight();

    // Spacers are added between visible content blocks, not before the first.
    let firstVisibleChild = true;
    const addVisibleChild = (child: Component): void => {
      if (!firstVisibleChild) {
        this.contentContainer.addChild(new Spacer(1));
      }
      firstVisibleChild = false;
      this.contentContainer.addChild(child);
    };

    let thinkingRunIndex = 0;
    for (let index = 0; index < message.content.length; index++) {
      const content = message.content[index];
      if (content.type === 'text' && content.text?.trim()) {
        const text = content.text.trim();
        const ledgerIndex = this.ledgers.length;
        const prev = previousLedgers[ledgerIndex];
        const ledger =
          prev !== undefined
            ? prev
            : new BlockLedger(
                this.outputPad,
                this.markdownTheme, // frozen blocks: full one-shot highlight
                incrementalTheme, // tail: incremental highlight
                undefined,
                false,
                createMarkdownTransform(
                  'assistant',
                  () => this.isStreaming,
                  this.markdownTransformers,
                  this.messageId,
                  this.timestamp
                )
              );
        ledger.setText(text);
        this.ledgers.push(ledger);
        for (const component of ledger.getComponents()) addVisibleChild(component);
      } else if (content.type === 'thinking') {
        const thinkingBlocks: string[] = [];
        for (; index < message.content.length; index++) {
          const next = message.content[index];
          if (next.type !== 'thinking') break;
          const thinking = next.thinking?.trim();
          if (thinking === undefined || thinking === '') continue;
          thinkingBlocks.push(thinking);
        }
        index--;
        if (thinkingBlocks.length === 0) continue;

        const runIndex = thinkingRunIndex++;
        const hidden = this.thinkingVisibilityOverrides.get(runIndex) ?? this.hideThinkingBlock;
        // A hidden run with an empty label renders nothing at all.
        if (hidden && this.hiddenThinkingLabel.trim() === '') continue;

        const thinking = thinkingBlocks.join('\n\n');
        const ledgerIndex = this.ledgers.length;
        const prev = previousLedgers[ledgerIndex];
        const ledger =
          prev !== undefined
            ? prev
            : new BlockLedger(
                this.outputPad,
                this.markdownTheme,
                incrementalTheme,
                (text: string) => theme.fg('thinkingText', text),
                true,
                createMarkdownTransform(
                  'assistant-thinking',
                  () => this.isStreaming,
                  this.markdownTransformers,
                  this.messageId,
                  this.timestamp
                )
              );
        ledger.setText(thinking);
        this.ledgers.push(ledger);

        const zone = new ThinkingBoundary([
          ...(hidden
            ? [
                new Text(
                  theme.italic(theme.fg('thinkingText', this.hiddenThinkingLabel)),
                  this.outputPad,
                  0
                ),
              ]
            : ledger.getComponents()),
        ]);
        addVisibleChild(
          new MouseRegion(zone, (event) => {
            if (event.type !== 'click' || event.button !== 'left') return undefined;
            this.thinkingVisibilityOverrides.set(runIndex, !hidden);
            if (this.lastMessage !== undefined) this.updateContent(this.lastMessage);
            return { handled: true };
          })
        );
      }
    }

    this.hasToolCalls = message.content.some((content) => content.type === 'toolCall');

    if (message.stopReason === 'length') {
      this.contentContainer.addChild(new Spacer(1));
      this.contentContainer.addChild(
        new Text(theme.fg('error', 'Response was truncated before completion.'), this.outputPad, 0)
      );
    } else if (!this.hasToolCalls) {
      if (message.stopReason === 'aborted') {
        const abortMessage =
          message.errorMessage !== undefined && message.errorMessage !== 'Request was aborted'
            ? message.errorMessage
            : 'Operation aborted';
        this.contentContainer.addChild(new Spacer(1));
        this.contentContainer.addChild(
          new Text(theme.fg('error', abortMessage), this.outputPad, 0)
        );
      } else if (message.stopReason === 'error') {
        this.contentContainer.addChild(new Spacer(1));
        this.contentContainer.addChild(
          new Text(
            theme.fg('error', `Error: ${message.errorMessage ?? 'Unknown error'}`),
            this.outputPad,
            0
          )
        );
      }
    }
  }
}
