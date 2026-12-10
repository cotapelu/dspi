import { RuleTester } from 'eslint';
import rule from './no-sync-io-in-async.ts';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

tester.run('no-sync-io-in-async', rule, {
  valid: [
    `const fs = require('fs'); fs.readFileSync('foo.txt');`,
    `async function foo() { const fs = await import('fs'); await fs.readFile('foo.txt'); }`,
    { code: `fs.readFileSync('foo.txt');`, filename: '/test/foo.test.ts' },
    { code: `fs.readFileSync('foo.txt');`, filename: '/scripts/build.ts' },
    `array.forEach(() => { fs.readFileSync('foo.txt'); });`,
    `async function foo() { obj.customSyncMethod(); }`,
    `async function foo() { const fs = await import('fs'); await fs.readFile('foo.txt'); }`,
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
        { messageId: 'syncIoInAsync', data: { method: 'pbkdf2Sync', asyncAlternative: 'pbkdf2' } },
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
