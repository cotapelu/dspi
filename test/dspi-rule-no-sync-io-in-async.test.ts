/**
 * dspi/no-sync-io-in-async — the rule's own suite.
 *
 * Ported from eslint-plugin-dspi/rules/no-sync-io-in-async.test.ts, which
 * imported RuleTester from 'eslint' — a package this tree never installed, so
 * the suite could not run. The toolchain is oxlint (vite-plus); its
 * plugins-dev export provides the ESLint-compatible RuleTester.
 *
 * Cases added on 2026-12-15: bare-identifier callees (`readFileSync(x)` via a
 * destructured import) and the module-level (non-async) valid case.
 */
import { test } from 'vite-plus/test';
import { RuleTester } from 'oxlint/plugins-dev';
import rule from '../eslint-plugin-dspi/rules/no-sync-io-in-async.ts';

const tester = new RuleTester({
  languageOptions: { sourceType: 'module', parserOptions: { lang: 'ts' } },
});

test('no-sync-io-in-async', () => {
  tester.run('no-sync-io-in-async', rule, {
    valid: [
      // Member-expression sync calls in SYNC functions are legal boot paths.
      `import { existsSync } from 'node:fs';
export function boot(): boolean { return existsSync('/p'); }`,
      `const fs = require('fs'); fs.readFileSync('foo.txt');`,
      `async function foo() { const fs = await import('fs'); await fs.readFile('foo.txt'); }`,
      { code: `fs.readFileSync('foo.txt');`, filename: '/test/foo.test.ts' },
      { code: `fs.readFileSync('foo.txt');`, filename: '/scripts/build.ts' },
      `array.forEach(() => { fs.readFileSync('foo.txt'); });`,
      `async function foo() { obj.customSyncMethod(); }`,
      // Sync I/O with no call at all (a bare reference) is not a blocking call.
      `async function foo() { return readFileSync; }`,
    ],
    invalid: [
      {
        code: `async function foo() { const fs = require('fs'); fs.readFileSync('foo.txt'); }`,
        errors: [
          {
            messageId: 'syncIoInAsync',
            data: { method: 'readFileSync', asyncAlternative: 'readFile' },
          },
        ],
      },
      // Bare-identifier callee: a destructured/imported sync call.
      {
        code: `import { readFileSync } from 'node:fs';
async function foo() { return readFileSync('foo.txt'); }`,
        errors: [
          {
            messageId: 'syncIoInAsync',
            data: { method: 'readFileSync', asyncAlternative: 'readFile' },
          },
        ],
      },
      {
        code: `const foo = async () => { fs.writeFileSync('foo.txt', 'bar'); };`,
        errors: [
          {
            messageId: 'syncIoInAsync',
            data: { method: 'writeFileSync', asyncAlternative: 'writeFile' },
          },
        ],
      },
      {
        code: `async function build() { const { execSync } = require('child_process'); execSync('npm run build'); }`,
        errors: [
          { messageId: 'syncIoInAsync', data: { method: 'execSync', asyncAlternative: 'exec' } },
        ],
      },
      {
        code: `async function run() { const { spawnSync } = require('child_process'); spawnSync('ls'); }`,
        errors: [
          { messageId: 'syncIoInAsync', data: { method: 'spawnSync', asyncAlternative: 'spawn' } },
        ],
      },
      {
        code: `async function hash() { const crypto = require('crypto'); crypto.pbkdf2Sync('secret', 'salt', 1000, 64, 'sha512'); }`,
        errors: [
          {
            messageId: 'syncIoInAsync',
            data: { method: 'pbkdf2Sync', asyncAlternative: 'pbkdf2' },
          },
        ],
      },
      {
        code: `async function compress() { const zlib = require('zlib'); zlib.gzipSync(Buffer.from('data')); }`,
        errors: [
          { messageId: 'syncIoInAsync', data: { method: 'gzipSync', asyncAlternative: 'gzip' } },
        ],
      },
      {
        code: `async function foo() { await bar(); fs.readFileSync('x'); }`,
        errors: [
          {
            messageId: 'syncIoInAsync',
            data: { method: 'readFileSync', asyncAlternative: 'readFile' },
          },
        ],
      },
      {
        code: `Promise.resolve().then(() => { fs.readFileSync('x'); });`,
        errors: [
          {
            messageId: 'syncIoInAsync',
            data: { method: 'readFileSync', asyncAlternative: 'readFile' },
          },
        ],
      },
      {
        code: `Promise.reject().catch(() => { fs.writeFileSync('x', 'y'); });`,
        errors: [
          {
            messageId: 'syncIoInAsync',
            data: { method: 'writeFileSync', asyncAlternative: 'writeFile' },
          },
        ],
      },
      {
        code: `Promise.resolve().finally(() => { fs.appendFileSync('x', 'y'); });`,
        errors: [
          {
            messageId: 'syncIoInAsync',
            data: { method: 'appendFileSync', asyncAlternative: 'appendFile' },
          },
        ],
      },
    ],
  });
});
