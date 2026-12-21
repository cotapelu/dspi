import { readSaver, writeSaver } from './saver-store.js';
import { allSavings } from './saver-stats.js';
import { describeSavings } from './token-saver/index.js';
import { CAVEMAN_LEVELS, PONYTAIL_LEVELS, OFF } from './token-saver/prompts.js';

/** /ofm saver [on|off|caveman|ponytail|stats] */
export function handleSaver(words: string[], notify: (message: string) => void): void {
  const verb = (words[1] ?? '').toLowerCase();
  if (verb === '') {
    handleSaverStatus(notify);
    return;
  }
  if (verb === 'on' || verb === 'off') {
    handleSaverToggle(verb, notify);
    return;
  }
  if (verb === 'caveman' || verb === 'ponytail') {
    handleSaverLevel(verb, words, notify);
    return;
  }
  if (verb === 'stats') {
    handleSaverStats(notify);
    return;
  }
  notify(
    'usage: /ofm saver on|off\n       /ofm saver caveman off|lite|full|ultra|wenyan-lite|wenyan|wenyan-ultra\n       /ofm saver ponytail off|lite|full|ultra\n       /ofm saver stats'
  );
}

function handleSaverStatus(notify: (message: string) => void): void {
  const saver = readSaver();
  const readings = allSavings();
  const measured =
    readings.length === 0
      ? 'no request measured yet'
      : readings
          .map(
            ({ provider, reading }) =>
              `${provider}: ${describeSavings(reading.stats) ?? 'switched off'}`
          )
          .join('\n');
  notify(
    `token saver: ${saver.rtk ? 'ON' : 'OFF'} · caveman: ${saver.caveman} · ponytail: ${saver.ponytail}\n${measured}`
  );
}

function handleSaverToggle(verb: string, notify: (message: string) => void): void {
  const stored = writeSaver({ rtk: verb === 'on' });
  notify(
    stored.rtk
      ? 'token saver on — tool output (ls / grep / git diff / logs / find / tree) is compacted before it leaves this machine. The transcript keeps the full result; only the request changes.'
      : 'token saver off — every request ships the tool output as it was returned'
  );
}

function handleSaverLevel(
  verb: string,
  words: string[],
  notify: (message: string) => void
): void {
  const levels = verb === 'caveman' ? CAVEMAN_LEVELS : PONYTAIL_LEVELS;
  const level = (words[2] ?? '').toLowerCase();
  if (!levels.includes(level as any)) {
    notify(`usage: /ofm saver ${verb} ${levels.join('|')}`);
    return;
  }
  writeSaver({ [verb]: level });
  notify(
    level === OFF
      ? `${verb} off — the prompt family is no longer added to the system prompt`
      : `${verb} ${level} — its prompt is added to the system prompt from the next turn. It changes how the model writes; your own instructions are left intact.`
  );
}

function handleSaverStats(notify: (message: string) => void): void {
  const readings = allSavings();
  if (readings.length === 0) {
    notify('no request measured yet — run a turn with the saver on');
    return;
  }
  notify(
    readings
      .map(
        ({ provider, reading }) =>
          `${provider}: ${describeSavings(reading.stats) ?? 'nothing compacted'}`
      )
      .join('\n')
  );
}
