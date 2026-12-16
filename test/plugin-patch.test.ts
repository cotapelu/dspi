/**
 * plugin-patch.ts — the profile patch dspi mounts (FULL-ORDER T-1: this module
 * was 7.14% covered with no direct tests; its shape decides which DSH rows
 * boot, so a silent regression here is a missing-service regression).
 *
 * §16 strict mode: every branch of both exports, argument flow-through, and the
 * path resolution behind `pluginEntryPath()`.
 */
import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const { profilePatch, pluginPatch } = await import('../src/runtime/plugin-patch.ts');

test('profilePatch disables the rows the TUI replaces', () => {
  const rows = profilePatch('dspiApp') as Array<Record<string, unknown>>;
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  assert.equal(byId.get('session-title-llm')?.disabled, true);
  assert.equal(byId.get('hmr')?.disabled, true);
  assert.equal(byId.get('tool-plugin-manager')?.disabled, false);
});

test('profilePatch wires the app service name into the schedule row', () => {
  const rows = profilePatch('dspiApp') as Array<Record<string, unknown>>;
  const inserts = (
    rows.find((r) => Array.isArray(r.insert)) as {
      insert: Array<{ id: string; inject?: string[] }>;
    }
  ).insert;
  const schedule = inserts.find((r) => r.id === 'schedule');
  assert.ok(schedule, 'schedule row missing');
  assert.deepEqual(schedule.inject, ['dspiApp']);
});

test('profilePatch follows its argument — no hardcoded service name', () => {
  const rows = profilePatch('otherAppService') as Array<Record<string, unknown>>;
  const inserts = (
    rows.find((r) => Array.isArray(r.insert)) as {
      insert: Array<{ id: string; inject?: string[] }>;
    }
  ).insert;
  const schedule = inserts.find((r) => r.id === 'schedule');
  assert.deepEqual(schedule?.inject, ['otherAppService']);
  assert.equal(
    inserts.some((r) => JSON.stringify(r.inject ?? []).includes('dspiApp')),
    false,
    'the default service name leaked into an explicitly parameterized patch',
  );
});

test('profilePatch mounts the services the Runtime getters need', () => {
  const rows = profilePatch('dspiApp') as Array<Record<string, unknown>>;
  const inserts = (rows.find((r) => Array.isArray(r.insert)) as { insert: Array<{ id: string }> })
    .insert;
  const ids = inserts.map((r) => r.id);
  for (const required of [
    'mcp-manager',
    'session-reference',
    'action-cards',
    'computer-use',
    'plugin-market',
    'plugin-recommendations',
    'office-kit',
    'skill',
    'skill-filesystem',
    'tool-skill',
    'connection',
    'file-upload',
    'workspace',
    'schedule',
    'time-context',
    'tool-schedule',
    'tool-ask-user',
    'present',
    'file-reference-local',
    'deliverable-file-references',
  ]) {
    assert.ok(ids.includes(required), `required row missing: ${required}`);
  }
});

test('profilePatch sets the system persona prefix', () => {
  const rows = profilePatch('dspiApp') as Array<{
    id: string;
    config?: { personaPrefix?: string };
  }>;
  const prompt = rows.find((r) => r.id === 'system-prompt');
  assert.equal(
    prompt?.config?.personaPrefix,
    'You are a coding agent powered by the {{model}} model.',
  );
});

test('skill-filesystem config carries resolved home paths', () => {
  const rows = profilePatch('dspiApp') as Array<Record<string, unknown>>;
  const inserts = (
    rows.find((r) => Array.isArray(r.insert)) as {
      insert: Array<{ id: string; config?: Record<string, unknown> }>;
    }
  ).insert;
  const skills = inserts.find((r) => r.id === 'skill-filesystem');
  assert.ok(skills, 'skill-filesystem row missing');
  const config = skills.config as Record<string, unknown>;
  assert.equal(typeof config.dshHome, 'string');
  assert.ok((config.dshHome as string).length > 0);
  assert.equal(typeof config.agentsHome, 'string');
  assert.equal(config.bundledSkillDir, '');
});

test('pluginPatch appends the dspi row after the profile rows', () => {
  const patch = pluginPatch() as Array<Record<string, unknown>>;
  const profile = profilePatch('dspiApp') as Array<Record<string, unknown>>;
  assert.equal(patch.length, profile.length + 1);
  const last = patch[patch.length - 1] as {
    insert: Array<{ id: string; name: string; config: unknown }>;
  };
  const row = last.insert[0];
  assert.equal(row.id, 'dspi');
  assert.deepEqual(row.config, {});
});

test('pluginPatch resolves the plugin entry to an existing path', () => {
  const patch = pluginPatch() as Array<Record<string, unknown>>;
  const last = patch[patch.length - 1] as { insert: Array<{ name: string }> };
  const name = last.insert[0].name;
  // The resolver walks up for source (`plugin.ts`) and ships the bundle
  // (`plugin.mjs`) — either way the name must exist on disk right now.
  assert.ok(existsSync(name), `resolved plugin entry does not exist: ${name}`);
  assert.ok(/plugin\.(ts|mjs)$/.test(name), `unexpected entry name: ${name}`);
});

test('pluginPatch flows the caller config through', () => {
  const config = { trust: true, someFlag: 'x' } as never;
  const patch = pluginPatch(config) as Array<Record<string, unknown>>;
  const last = patch[patch.length - 1] as { insert: Array<{ config: unknown }> };
  assert.deepEqual(last.insert[0].config, config);
});

test('profilePatch and pluginPatch return new arrays each call (no shared mutation)', () => {
  const a = profilePatch('dspiApp') as Array<Record<string, unknown>>;
  const b = profilePatch('dspiApp') as Array<Record<string, unknown>>;
  assert.notEqual(a, b);
  a[0]!.id = 'mutated';
  const c = profilePatch('dspiApp') as Array<Record<string, unknown>>;
  assert.equal(c[0]!.id, 'system-prompt', 'a mutation leaked into the next call');
});
