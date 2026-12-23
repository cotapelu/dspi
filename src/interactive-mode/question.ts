import {
  Component,
  Input,
  matchesKey,
  SelectList,
  Text,
  truncateToWidth,
} from '@earendil-works/pi-tui';
import type { AskUserQuestionItem, AskUserQuestionAnswer } from '../runtime/contract.ts';
import { selectionTheme } from './picker.ts';
import { keyDisplayText, keyHint } from './keybinding-hints.ts';
import { accent, dim, safeText } from './theme.ts';

type Question = AskUserQuestionItem;
type State = {
  index: number;
  selected: Set<number>;
  input: Input;
  answer?: AskUserQuestionAnswer['answers'][number];
};

/** Upper bound on option rows; more choices scroll inside the list. */
const MAX_VISIBLE_OPTIONS = 10;

export class QuestionPanel implements Component {
  readonly capturesViewportInput = true;
  onAnswer?: (answer: AskUserQuestionAnswer) => void;
  onCancel?: () => void;
  private readonly questions: Question[];
  private readonly states: State[];
  private current = 0;
  private active = false;
  private readonly height?: number | (() => number);

  constructor(questions: Question[], height?: number | (() => number)) {
    if (!questions.length) throw new Error('No questions supplied');
    this.questions = questions;
    this.height = height;
    this.states = questions.map(() => {
      const input = new Input({ prompt: accent('┃ '), placeholder: 'Type your answer…' });
      input.onSubmit = () => this.confirm();
      return { index: 0, selected: new Set(), input };
    });
  }

  get focused() {
    return this.active;
  }

  set focused(value: boolean) {
    this.active = value;
    this.states.forEach((state, index) => {
      state.input.focused = value && index === this.current;
    });
  }

  invalidate() {
    this.states.forEach((state) => state.input.invalidate());
  }

  private get question() {
    return this.questions[this.current];
  }

  private get state() {
    return this.states[this.current];
  }

  private get customAllowed() {
    return this.question.intent?.kind !== 'approval';
  }

  private get optionCount() {
    return (this.question.options?.length ?? 0) + (this.customAllowed ? 1 : 0);
  }

  private get editing() {
    return this.customAllowed && this.state.index === (this.question.options?.length ?? 0);
  }

  private switchQuestion(direction: number) {
    this.current = (this.current + direction + this.questions.length) % this.questions.length;
    this.focused = this.active;
  }

  private confirm() {
    const options = this.question.options ?? [];
    const state = this.state;
    const selected = this.question.multiSelect
      ? [...state.selected].map((index) => options[index].label)
      : state.index < options.length
        ? [options[state.index].label]
        : [];
    const custom = this.editing ? state.input.getValue().trim() : '';
    if (this.editing && !custom) return;
    if (!selected.length && !custom) return;
    state.answer = { id: this.question.id, selected, ...(custom ? { custom } : {}) };
    const next = this.states.findIndex((item) => !item.answer);
    if (next < 0) this.onAnswer?.({ answers: this.states.map((item) => item.answer!) });
    else {
      this.current = next;
      this.focused = this.active;
    }
  }

  handleInput(data: string) {
    if (matchesKey(data, 'escape')) {
      if (this.current > 0) {
        this.current--;
        this.focused = this.active;
      } else {
        this.onCancel?.();
      }
      return;
    }
    if (matchesKey(data, 'tab') || matchesKey(data, 'shift+tab')) {
      this.switchQuestion(matchesKey(data, 'shift+tab') ? -1 : 1);
      return;
    }
    if (this.handleNavigation(data)) return;
    if (matchesKey(data, 'enter')) {
      this.confirm();
      return;
    }
    if (this.handleEditing(data)) return;
    if (this.handleSelection(data)) return;
  }

  private handleNavigation(data: string): boolean {
    if (matchesKey(data, 'up') || matchesKey(data, 'down')) {
      const direction = matchesKey(data, 'up') ? -1 : 1;
      this.state.index = (this.state.index + direction + this.optionCount) % this.optionCount;
      this.state.answer = undefined;
      return true;
    }
    return false;
  }

  private handleEditing(data: string): boolean {
    if (this.editing) {
      this.state.answer = undefined;
      this.state.input.handleInput(data);
      return true;
    }
    return false;
  }

  private handleSelection(data: string): boolean {
    if (this.question.multiSelect && data === ' ') {
      this.toggle(this.state.index);
      return true;
    }
    if (/^[1-9]$/.test(data) && Number(data) <= this.optionCount) {
      this.state.index = Number(data) - 1;
      this.state.answer = undefined;
      if (this.editing) return true;
      if (this.question.multiSelect) this.toggle(this.state.index);
      else this.confirm();
      return true;
    }
    return false;
  }

  private toggle(index: number) {
    if (this.state.selected.has(index)) this.state.selected.delete(index);
    else this.state.selected.add(index);
    this.state.answer = undefined;
  }

  /** Current height budget in rows; unlimited when the caller gave none. */
  private budget() {
    const value = typeof this.height === 'function' ? this.height() : this.height;
    if (value === undefined || !Number.isFinite(value)) return Number.POSITIVE_INFINITY;
    return Math.max(1, Math.floor(value));
  }

  private optionRows(total: number, fixed: number) {
    const cap = Math.min(MAX_VISIBLE_OPTIONS, total);
    const height = this.budget();
    if (height === Number.POSITIVE_INFINITY) return cap;
    const room = height - fixed;
    if (room < 1) return 0;
    if (room >= total) return total;
    return Math.max(1, Math.min(cap, room - 1));
  }

  render(width: number): string[] {
    const parts = this.renderParts(width);
    if (parts.visible < 1)
      return this.renderCompact(parts.questionLines, parts.inputLines, parts.budget);
    return renderFull(
      width,
      parts.questionLines,
      parts.detailLines,
      parts.inputLines,
      parts.helpLines,
      parts.headingLines,
      parts.showDetail,
      parts.showHelp,
      parts.labels,
      parts.budget,
      parts.visible
    );
  }

  private renderParts(width: number) {
    const options = this.question.options ?? [];
    const labels = buildLabels(options, this.customAllowed);
    const questionLines = renderText(safeText(this.question.question), width);
    const detailLines = this.question.detail
      ? renderText(dim(safeText(this.question.detail)), width)
      : [];
    const inputLines = this.editing
      ? this.state.input
          .render(Math.max(1, width - 4))
          .map((line) => truncateToWidth('  ' + line, width))
      : [];
    const helpKey = buildHelpKey(
      Boolean(this.editing),
      Boolean(this.question.multiSelect),
      labels.length,
      Boolean(this.questions.length > 1)
    );
    const helpLines = renderText(dim(helpKey), width);
    const headingLines = renderText(dim('Question'), width);
    const budget = this.budget();
    const layout = fitQuestionList(
      labels.length,
      budget,
      questionLines,
      detailLines,
      inputLines,
      helpLines,
      this.editing
    );
    return {
      labels,
      questionLines,
      detailLines,
      inputLines,
      helpLines,
      headingLines,
      budget,
      ...layout,
    };
  }

  private renderCompact(question: string[], input: string[], budget: number): string[] {
    const limited = Math.max(1, Math.floor(budget));
    if (!input.length) return question.slice(0, limited);
    const head = question.slice(0, Math.max(0, limited - input.length));
    return [...head, ...input].slice(-limited);
  }
}

function buildLabels(options: AskUserQuestionItem['options'], customAllowed: boolean): string[] {
  return [
    ...(options ?? []).map((option) => safeText(option.label)),
    ...(customAllowed ? ['Other'] : []),
  ];
}

function buildHelpKey(
  editing: boolean,
  multiSelect: boolean,
  labelCount: number,
  hasMultipleQuestions: boolean
): string {
  const help = editing
    ? 'type answer'
    : multiSelect
      ? 'Space toggle'
      : `1–${Math.min(9, labelCount)} choose now`;
  if (editing)
    return `${help} · ${keyHint('tui.select.confirm', 'confirm')} · ${keyHint('tui.select.cancel', 'back')}`;
  const parts: string[] = [
    keyDisplayText('tui.select.down'),
    'move',
    multiSelect ? 'Space toggle' : `1–${Math.min(9, labelCount)} choose now`,
    keyHint('tui.select.confirm', 'select'),
    keyHint('tui.select.cancel', 'back'),
  ];
  if (hasMultipleQuestions) parts.splice(3, 0, keyDisplayText('tui.input.tab'), 'questions');
  return parts.join(' · ');
}

function renderText(value: string, width: number): string[] {
  return [...new Text(value, 1, 0).render(width)];
}

interface QuestionLayout {
  visible: number;
  showDetail: boolean;
  showHelp: boolean;
}

/**
 * Pick how much detail/help to keep so the option list still fits: drop the
 * detail block first, then the help line, taking whichever frees more rows.
 */
function fitQuestionList(
  labelCount: number,
  budget: number,
  questionLines: string[],
  detailLines: string[],
  inputLines: string[],
  helpLines: string[],
  editing: boolean
): QuestionLayout {
  const need = Math.min(2, labelCount);
  let visible = computeVisible(
    labelCount,
    budget,
    questionLines,
    detailLines,
    inputLines,
    helpLines,
    true,
    true,
    editing
  );
  let showDetail = true;
  let showHelp = true;
  for (const candidate of [
    { detail: true, help: false },
    { detail: false, help: false },
  ]) {
    if (visible >= need) break;
    const rows = computeVisible(
      labelCount,
      budget,
      questionLines,
      detailLines,
      inputLines,
      helpLines,
      candidate.detail,
      candidate.help,
      editing
    );
    if (rows > visible) {
      visible = rows;
      showDetail = candidate.detail;
      showHelp = candidate.help;
    }
  }
  return { visible, showDetail, showHelp };
}

function computeVisible(
  total: number,
  budget: number,
  question: string[],
  detail: string[],
  input: string[],
  helpLines: string[],
  includeDetail: boolean,
  includeHelp: boolean,
  editing: boolean
): number {
  const fixed =
    question.length +
    (includeDetail ? detail.length : 0) +
    (editing ? 1 + input.length : 0) +
    (includeHelp ? helpLines.length : 0);
  const cap = Math.min(MAX_VISIBLE_OPTIONS, total);
  const height = budget;
  if (height === Number.POSITIVE_INFINITY) return cap;
  const room = height - fixed;
  if (room < 1) return 0;
  if (room >= total) return Math.min(cap, total);
  return Math.max(1, Math.min(cap, room - 1));
}

function renderFull(
  width: number,
  question: string[],
  detail: string[],
  input: string[],
  helpLines: string[],
  heading: string[],
  showDetail: boolean,
  showHelp: boolean,
  labels: string[],
  budget: number,
  visible: number
): string[] {
  let head = [...question, ...(showDetail ? detail : [])];
  let foot = input.length ? ['', ...input] : [];
  if (showHelp) foot.push(...helpLines);
  // Remaining budget for the list block. A clipped list renders one extra
  // row for SelectList's scroll indicator ("(1/13)"), so the slice must use
  // the room left in the budget — not the option-row count — or the
  // indicator gets cut and short panels lose a row.
  const room =
    budget === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : Math.max(0, budget - head.length - foot.length);
  const listLines = renderList(width, labels, visible, room);
  return [...head, ...listLines, ...foot];
}

function renderList(width: number, labels: string[], visible: number, room: number): string[] {
  const maxRows = Math.min(labels.length, Math.max(1, visible));
  const list = new SelectList(
    labels.map((label, index) => ({
      value: String(index),
      label: `${index + 1}) ${label}`,
      description: undefined,
    })),
    maxRows,
    selectionTheme
  );
  list.setSelectedIndex(0);
  let lines = list
    .render(Math.max(1, width - 4))
    .map((line) => truncateToWidth('  ' + line, width));
  if (lines.length > room) lines = lines.slice(0, room);
  return lines;
}
