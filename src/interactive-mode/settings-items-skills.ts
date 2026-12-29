import type { SettingRow } from './settings-items-types.ts';

/** Skills and steering settings rows. */
export function SkillsSteeringRows(): SettingRow[] {
  return [
    // ── Skills / Steering ──
    [
      'enableSkillCommands',
      'Enable skill commands',
      'Stored only — skills are loaded by DSH; no toggle yet',
      'skills',
      'info',
    ],
    [
      'steeringMode',
      'Steering mode',
      'Stored only — mid-turn steering is not configurable yet',
      'steering',
      'info',
    ],
    [
      'followUpMode',
      'Follow-up mode',
      'Stored only — follow-ups queue after the turn',
      'steering',
      'info',
    ],
  ];
}
